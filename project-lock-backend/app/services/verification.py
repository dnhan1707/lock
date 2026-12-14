"""Phone codes: ask for one, then enter it (versions/version3.md, "Codes").

The same rules for every purpose:
- signup: proves the number before the account is created.
- verify: an existing account proves its number.
- reset: forgot password.

Asking again replaces the previous code (only the newest works), but not within
`verification_resend_seconds` of the last one. A code works for `verification_code_ttl_minutes`, allows
`verification_max_attempts` wrong tries, and is deleted when used.
"""

from datetime import UTC, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import settings
from app.core.errors import AppError
from app.db.models.phone_code import PhoneCode
from app.services import sms

Purpose = Literal["signup", "verify", "reset"]


class CodeSentResponse(BaseModel):
    expires_in: int = Field(description="Seconds until the code stops working.")
    resend_in: int = Field(description="Seconds before another code can be asked for.")


def _hash(code: str) -> bytes:
    # Upper or lower case both work, and spaces around the code are ignored.
    return security.hash_token(code.strip().upper())


def code_sent() -> CodeSentResponse:
    return CodeSentResponse(
        expires_in=settings.verification_code_ttl_minutes * 60, resend_in=settings.verification_resend_seconds
    )


def invalid_code(attempts_left: int | None = None) -> AppError:
    details = None if attempts_left is None else {"attempts_left": attempts_left}
    return AppError(400, "INVALID_CODE", "That code is wrong.", details)


async def request_code(db: AsyncSession, phone: str, purpose: Purpose, *, quiet_cooldown: bool = False) -> None:
    """Store a new code for (phone, purpose) and send it. Commits.

    One statement, so two requests at the same moment can't both send: the row is replaced only if the last
    code was sent long enough ago. With quiet_cooldown, asking too soon does nothing instead of failing
    (password reset must answer the same whether or not the number has an account).
    """
    code = sms.new_code()
    now = datetime.now(UTC)
    values = {
        "phone": phone,
        "purpose": purpose,
        "code_hash": _hash(code),
        "attempts": 0,
        "expires_at": now + timedelta(minutes=settings.verification_code_ttl_minutes),
        "sent_at": now,
    }
    stmt = insert(PhoneCode).values(**values)
    stmt = stmt.on_conflict_do_update(
        index_elements=[PhoneCode.phone, PhoneCode.purpose],
        set_={k: stmt.excluded[k] for k in ("code_hash", "attempts", "expires_at", "sent_at")},
        where=PhoneCode.sent_at <= now - timedelta(seconds=settings.verification_resend_seconds),
    ).returning(PhoneCode.id)
    replaced = await db.scalar(stmt)
    await db.commit()

    if replaced is None:
        if quiet_cooldown:
            return
        last_sent = await db.scalar(
            select(PhoneCode.sent_at).where(PhoneCode.phone == phone, PhoneCode.purpose == purpose)
        )
        wait = settings.verification_resend_seconds
        if last_sent is not None:
            wait = max(1, int((last_sent + timedelta(seconds=wait) - now).total_seconds()) + 1)
        raise AppError(
            429, "CODE_RECENTLY_SENT", "A code was just sent. Wait a moment before asking again.", {"retry_after": wait}
        )
    await sms.send_code(phone, code)


async def check_code(db: AsyncSession, phone: str, purpose: Purpose, code: str) -> bool:
    """Lock the code row and check `code`. On success the row is deleted (the caller commits along with its
    own changes). Returns False when there is no code for this number. Raises on a wrong, expired or
    used-up code; a wrong try is committed right away so it counts even though the request fails.
    """
    row = await db.scalar(
        select(PhoneCode).where(PhoneCode.phone == phone, PhoneCode.purpose == purpose).with_for_update()
    )
    if row is None:
        return False
    if row.attempts >= settings.verification_max_attempts:
        await db.rollback()
        raise AppError(400, "TOO_MANY_ATTEMPTS", "Too many tries. Get a new code.")
    if row.expires_at <= datetime.now(UTC):
        await db.rollback()
        raise AppError(400, "CODE_EXPIRED", "This code has expired. Get a new code.")
    if not security.constant_time_equal(row.code_hash, _hash(code)):
        row.attempts += 1
        attempts_left = settings.verification_max_attempts - row.attempts
        await db.commit()
        raise invalid_code(attempts_left)
    await db.delete(row)
    return True
