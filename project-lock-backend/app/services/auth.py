"""Sign up, log in, and the refresh-token lifecycle. Routes stay thin and call these."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import settings
from app.core.errors import AppError
from app.core.phone import normalize_phone
from app.db.models.refresh_token import RefreshToken
from app.db.models.user import User
from app.schemas.auth import LoginRequest, PasswordResetRequest, PhoneRequest, SignupRequest, TokenResponse
from app.services import push, sms, verification
from app.services.verification import CodeSentResponse

def _invalid_credentials() -> AppError:
    # Same error for unknown phone and wrong password, so it does not reveal which numbers have accounts.
    return AppError(401, "INVALID_CREDENTIALS", "Phone number or password is wrong.")


def _invalid_refresh() -> AppError:
    return AppError(401, "INVALID_REFRESH_TOKEN", "Session expired. Log in again.")


def _phone_taken() -> AppError:
    return AppError(409, "PHONE_TAKEN", "An account with this phone number already exists.")


async def _phone_has_account(db: AsyncSession, phone: str) -> bool:
    return await db.scalar(select(User.id).where(User.phone == phone)) is not None


async def signup_code(db: AsyncSession, data: PhoneRequest) -> CodeSentResponse:
    """Step 1 of signup: send a code to the number. Nothing else is stored until the code is entered."""
    phone = normalize_phone(data.phone, data.region or settings.default_phone_region)
    if await _phone_has_account(db, phone):
        raise _phone_taken()
    await verification.request_code(db, phone, "signup")
    return verification.code_sent()


async def signup(db: AsyncSession, data: SignupRequest) -> TokenResponse:
    """Step 2: the code proves the number, and the account is created verified."""
    phone = normalize_phone(data.phone, data.region or settings.default_phone_region)
    if await _phone_has_account(db, phone):
        raise _phone_taken()

    password_hash = await security.hash_password(data.password)
    if not await verification.check_code(db, phone, "signup", data.code):
        # No code waiting. If two people signed up with this number at once, the other one just used it.
        if await _phone_has_account(db, phone):
            raise _phone_taken()
        raise verification.invalid_code()

    user = User(
        phone=phone,
        password_hash=password_hash,
        first_name=data.first_name,
        last_name=data.last_name,
        phone_verified_at=datetime.now(UTC),
    )
    db.add(user)
    try:
        await db.flush()  # sends the INSERT so the unique constraint is checked and user.id is filled in
    except IntegrityError as exc:
        # Two signups with the same phone at the same moment: both passed the check above,
        # and the unique constraint on users.phone stops the second one here.
        await db.rollback()
        raise _phone_taken() from exc

    tokens = _issue_tokens(db, user.id)
    await db.commit()
    return tokens


async def login(db: AsyncSession, data: LoginRequest) -> TokenResponse:
    try:
        phone = normalize_phone(data.phone, data.region or settings.default_phone_region)
    except AppError:
        raise _invalid_credentials() from None

    user = await db.scalar(select(User).where(User.phone == phone))
    # Always run the slow password check, even for an unknown phone (see security.verify_password).
    if not await security.verify_password(user.password_hash if user else None, data.password):
        raise _invalid_credentials()
    assert user is not None

    if security.password_needs_rehash(user.password_hash):
        user.password_hash = await security.hash_password(data.password)

    tokens = _issue_tokens(db, user.id)
    await db.commit()
    return tokens


async def password_reset_code(db: AsyncSession, data: PhoneRequest) -> CodeSentResponse:
    """Forgot password, step 1. Answers the same whether or not the number has an account."""
    phone = normalize_phone(data.phone, data.region or settings.default_phone_region)
    if await _phone_has_account(db, phone):
        await verification.request_code(db, phone, "reset", quiet_cooldown=True)
    else:
        sms.new_code()  # same error as a real request when codes are switched off
    return verification.code_sent()


async def password_reset(db: AsyncSession, data: PasswordResetRequest) -> TokenResponse:
    """Forgot password, step 2: set the new password, log out every other session, and log in here."""
    try:
        phone = normalize_phone(data.phone, data.region or settings.default_phone_region)
    except AppError:
        raise verification.invalid_code() from None

    password_hash = await security.hash_password(data.new_password)
    # The user row is locked before the code row, like everywhere else (app/services/locks.py).
    user = await db.scalar(select(User).where(User.phone == phone).with_for_update())
    if user is None or not await verification.check_code(db, phone, "reset", data.code):
        await db.rollback()
        raise verification.invalid_code()

    now = datetime.now(UTC)
    user.password_hash = password_hash
    if user.phone_verified_at is None:
        user.phone_verified_at = now  # the code proved the number too
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await push.forget_all_tokens(db, user.id)  # this phone connects again after logging in
    tokens = _issue_tokens(db, user.id)
    await db.commit()
    return tokens


async def refresh(db: AsyncSession, refresh_token: str) -> TokenResponse:
    """Rotate: the old refresh token is revoked and a new pair is issued."""
    now = datetime.now(UTC)
    # FOR UPDATE: if the same token is sent twice at once, the second request waits here,
    # then sees it already revoked.
    row = await db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == security.hash_token(refresh_token)).with_for_update()
    )
    if row is None:
        raise _invalid_refresh()

    if row.revoked_at is not None:
        # A revoked token came back: it was probably stolen and used by someone else.
        # Revoke every session of this user so the thief loses access too.
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == row.user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        await db.commit()
        raise _invalid_refresh()

    if row.expires_at <= now:
        raise _invalid_refresh()

    row.revoked_at = now
    tokens = _issue_tokens(db, row.user_id)
    await db.commit()
    return tokens


async def logout(db: AsyncSession, refresh_token: str, push_token: str | None = None) -> None:
    """Revoke the session, and stop notifications to this phone (`push_token`, if the app sends it).
    Unknown or already-revoked tokens are ignored, so logout always succeeds."""
    token_hash = security.hash_token(refresh_token)
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.token_hash == token_hash, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    if push_token:
        # Only the account this session belongs to can drop the phone (revoked sessions count: logging
        # out twice still works).
        user_id = await db.scalar(select(RefreshToken.user_id).where(RefreshToken.token_hash == token_hash))
        if user_id is not None:
            await push.forget_token(db, user_id, push_token)
    await db.commit()


def _issue_tokens(db: AsyncSession, user_id: uuid.UUID) -> TokenResponse:
    """Add a refresh token row to the session (the caller commits) and return both tokens."""
    refresh_token, token_hash = security.new_opaque_token()
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=token_hash,
            expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_ttl_days),
        )
    )
    return TokenResponse(
        access_token=security.create_access_token(user_id),
        refresh_token=refresh_token,
        expires_in=settings.access_token_ttl_minutes * 60,
    )
