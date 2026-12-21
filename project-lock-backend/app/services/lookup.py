"""Looking someone up by their full phone number (versions/version3.md, "Looking someone up").

Shows status, how long past locks lasted, when the account was made, and whether it is being deleted
("Leaving Lock", versions/version4.md part 2). Never partner names, who ended a lock, or dates of past locks.
Each user can search `lookups_per_hour` times per hour, so nobody can try every number.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import AppError
from app.core.phone import normalize_phone
from app.db.models.phone_lookup import PhoneLookup
from app.db.models.user import User
from app.schemas.lookup import LookupResponse, PastLock, PublicProfile
from app.services import photos
from app.services.breakups import history
from app.services.locks import lock_users

DAY = timedelta(days=1)


async def _count_lookup(db: AsyncSession, searcher_id: uuid.UUID) -> None:
    """Record one search, or refuse if the hourly limit is reached. The searcher's row lock makes
    simultaneous searches count one at a time."""
    now = datetime.now(UTC)
    await lock_users(db, searcher_id)
    window_start = now - timedelta(hours=1)
    recent = select(PhoneLookup.created_at).where(
        PhoneLookup.searcher_id == searcher_id, PhoneLookup.created_at > window_start
    )
    count = await db.scalar(select(func.count()).select_from(recent.subquery()))
    if count is not None and count >= settings.lookups_per_hour:
        oldest = await db.scalar(recent.order_by(PhoneLookup.created_at).limit(1))
        wait = int(((oldest or now) + timedelta(hours=1) - now).total_seconds()) + 1
        await db.rollback()
        raise AppError(
            429, "TOO_MANY_LOOKUPS", "You've looked up a lot of numbers. Try again later.", {"retry_after": wait}
        )
    db.add(PhoneLookup(searcher_id=searcher_id, created_at=now))
    await db.commit()


async def lookup(db: AsyncSession, searcher: User, phone: str, region: str | None) -> LookupResponse:
    searcher_id = searcher.id
    normalized = normalize_phone(phone, region or settings.default_phone_region)  # 422 before it counts
    await _count_lookup(db, searcher_id)

    user = await db.scalar(select(User).where(User.phone == normalized))
    if user is None:
        return LookupResponse(profile=None)

    entries = await history(db, user.id)
    current = next((e for e in entries if e.ended_at is None), None)
    # history() is newest first, which is the order shown.
    # The face: single -> their own photo; locked -> their partner's, if the partner shares it (part 3).
    partner = await db.get(User, current.partner.id) if current and current.partner else None
    photo_url = (photos.shared_link(partner) if partner else None) if current else photos.own_link(user)
    past = [PastLock(lasted_days=(e.ended_at - e.locked_at) // DAY) for e in entries if e.ended_at is not None]
    return LookupResponse(
        profile=PublicProfile(
            first_name=user.first_name,
            last_name=user.last_name,
            status="locked" if current else "single",
            locked_since=current.locked_at if current else None,
            past_locks=past,
            joined_at=user.created_at,
            leaving=user.delete_after is not None,
            photo_url=photo_url,
            photo_is_own=current is None and photo_url is not None,
            is_me=user.id == searcher_id,
        )
    )


async def forget_old_lookups(db: AsyncSession) -> None:
    """Search records are only needed for the hourly limit. Called by the clean-up job."""
    await db.execute(delete(PhoneLookup).where(PhoneLookup.created_at < datetime.now(UTC) - DAY))
    await db.commit()
