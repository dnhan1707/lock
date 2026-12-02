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
from app.schemas.auth import LoginRequest, SignupRequest, TokenResponse

def _invalid_credentials() -> AppError:
    # Same error for unknown phone and wrong password, so it does not reveal which numbers have accounts.
    return AppError(401, "INVALID_CREDENTIALS", "Phone number or password is wrong.")


def _invalid_refresh() -> AppError:
    return AppError(401, "INVALID_REFRESH_TOKEN", "Session expired. Log in again.")


async def signup(db: AsyncSession, data: SignupRequest) -> TokenResponse:
    phone = normalize_phone(data.phone, data.region or settings.default_phone_region)
    if await db.scalar(select(User.id).where(User.phone == phone)) is not None:
        raise AppError(409, "PHONE_TAKEN", "An account with this phone number already exists.")

    user = User(
        phone=phone,
        password_hash=await security.hash_password(data.password),
        first_name=data.first_name,
        last_name=data.last_name,
    )
    db.add(user)
    try:
        await db.flush()  # sends the INSERT so the unique constraint is checked and user.id is filled in
    except IntegrityError as exc:
        # Two signups with the same phone at the same moment: both passed the check above,
        # and the unique constraint on users.phone stops the second one here.
        await db.rollback()
        raise AppError(409, "PHONE_TAKEN", "An account with this phone number already exists.") from exc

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


async def logout(db: AsyncSession, refresh_token: str) -> None:
    """Revoke the session. Unknown or already-revoked tokens are ignored, so logout always succeeds."""
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.token_hash == security.hash_token(refresh_token), RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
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
