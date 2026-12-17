"""Account deletion (versions/version2.md, "Deleting your account").

- Schedule: the account is removed after `account_deletion_days`. Until then the user can log in and cancel.
  A lock is ended right away (as a breakup by this user), and invites are blocked while it is pending.
- There is no "Remove now" (removed in versions/version4.md part 2): deleting always waits, so it can't be a
  quick way to wipe a history.
- Removal deletes the user and everything about them. Their ex keeps their own history entry, which then
  shows "a deleted account" (partner = null). The phone number can sign up again as a new account.

Locking order follows app/services/locks.py: users rows first (sorted), then everything else.
"""

import logging
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, exists, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import AppError
from app.db.models.breakup_request import BreakupRequest
from app.db.models.invite import Invite
from app.db.models.phone_code import PhoneCode
from app.db.models.phone_lookup import PhoneLookup
from app.db.models.refresh_token import RefreshToken
from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.user import User
from app.schemas.user import DeletionInfo
from app.services import photos, push, together
from app.services.breakups import active_lock, end_relationship
from app.services.locks import lock_users

log = logging.getLogger(__name__)


def deletion_pending() -> AppError:
    return AppError(
        409, "DELETION_PENDING", "Your account is scheduled for deletion. Cancel the deletion to lock in."
    )


def deletion_info(user: User) -> DeletionInfo | None:
    if user.deletion_requested_at is None or user.delete_after is None:
        return None
    return DeletionInfo(requested_at=user.deletion_requested_at, delete_after=user.delete_after)


async def _lock_self_and_partner(db: AsyncSession, user_id: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID] | None:
    """Lock this user's row and, if they are locked, their partner's (sorted). Returns the active lock or None.

    The partner is read before taking the row locks. If the lock state changed in between (an accept or a
    breakup finished at that moment), release everything and read again.
    """
    while True:
        found = await active_lock(db, user_id)
        await lock_users(db, user_id, *([found[1]] if found else []))
        now_found = await active_lock(db, user_id)
        if now_found == found or (found is not None and now_found is None):
            return now_found  # unchanged, or ended meanwhile (we hold both rows anyway)
        await db.rollback()


async def _end_lock_if_any(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> None:
    """Caller holds the row locks from _lock_self_and_partner. Ends the lock as a breakup by this user."""
    found = await active_lock(db, user_id)
    if found is not None:
        await end_relationship(db, found[0], reason="solo", ended_by=user_id, seen_by=user_id, now=now)
        name = await db.scalar(select(User.first_name).where(User.id == user_id))
        assert name is not None  # the caller holds this user's row lock
        push.notify_lock_ended(db, found[1], by=name)


async def _reload(db: AsyncSession, user_id: uuid.UUID) -> User | None:
    return await db.get(User, user_id, populate_existing=True)


# Each entry point copies user.id first: _lock_self_and_partner may roll back, which expires `user`.


async def schedule_deletion(db: AsyncSession, user: User) -> DeletionInfo:
    user_id = user.id
    await _lock_self_and_partner(db, user_id)
    fresh = await _reload(db, user_id)
    assert fresh is not None
    if (info := deletion_info(fresh)) is not None:
        await db.rollback()
        return info  # already scheduled: keep the original date

    now = datetime.now(UTC)
    await _end_lock_if_any(db, user_id, now)
    await db.execute(
        update(Invite)
        .where(Invite.sender_id == user_id, Invite.status == "pending")
        .values(status="cancelled", resolved_at=now)
    )
    fresh.deletion_requested_at = now
    fresh.delete_after = now + timedelta(days=settings.account_deletion_days)
    await db.commit()
    info = deletion_info(fresh)
    assert info is not None
    return info


async def cancel_deletion(db: AsyncSession, user: User) -> None:
    await lock_users(db, user.id)
    fresh = await _reload(db, user.id)
    assert fresh is not None
    if fresh.delete_after is None:
        raise AppError(409, "NO_DELETION_PENDING", "Your account is not scheduled for deletion.")
    fresh.deletion_requested_at = None
    fresh.delete_after = None
    fresh.deletion_reminded_at = None  # asking again later sends a new reminder
    await db.commit()


async def _remove(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> list[str]:
    """Delete the user and their data. Caller holds the row locks and commits, then deletes the photo file
    and wish photos (returned) with photos.forget_file: a file can't be rolled back, so they go only once the
    commit worked."""
    await _end_lock_if_any(db, user_id, now)

    await db.execute(delete(RefreshToken).where(RefreshToken.user_id == user_id))
    # Their phones (push_tokens) go with the user row: ON DELETE CASCADE.
    await db.execute(delete(PhoneLookup).where(PhoneLookup.searcher_id == user_id))
    await db.execute(delete(Invite).where(or_(Invite.sender_id == user_id, Invite.responder_id == user_id)))
    await db.execute(delete(BreakupRequest).where(BreakupRequest.sender_id == user_id))
    # The ex's history keeps "<deleted account> ended the lock with you": ended_by just loses the name.
    await db.execute(update(Relationship).where(Relationship.ended_by == user_id).values(ended_by=None))
    await db.execute(delete(RelationshipMember).where(RelationshipMember.user_id == user_id))

    # Locks with nobody left in them (both accounts deleted) are removed entirely.
    orphaned = select(Relationship.id).where(
        ~exists().where(RelationshipMember.relationship_id == Relationship.id)
    )
    orphan_ids = (await db.scalars(orphaned)).all()
    if orphan_ids:
        await db.execute(delete(Invite).where(Invite.relationship_id.in_(orphan_ids)))
        await db.execute(delete(BreakupRequest).where(BreakupRequest.relationship_id.in_(orphan_ids)))
        await db.execute(delete(Relationship).where(Relationship.id.in_(orphan_ids)))

    phone, photo_key = (await db.execute(select(User.phone, User.photo_key).where(User.id == user_id))).one()
    files = ([photo_key] if photo_key else []) + await together.wish_photo_keys(db, user_id)
    await db.execute(delete(PhoneCode).where(PhoneCode.phone == phone))
    # Their photo reports, upload records and wishes go with the user row: ON DELETE CASCADE.
    # Plans they added stay for the ex ("added by a deleted account"): added_by/done_by become null.
    await db.execute(delete(User).where(User.id == user_id))
    return files


async def purge_due_accounts(db: AsyncSession) -> int:
    """Remove every account whose scheduled deletion date has passed. Returns how many were removed.

    Safe to run from several places at once: each account is re-checked under its row lock.
    """
    now = datetime.now(UTC)
    due = (await db.scalars(select(User.id).where(User.delete_after <= now))).all()
    await db.rollback()
    removed = 0
    for user_id in due:
        await _lock_self_and_partner(db, user_id)
        user = await _reload(db, user_id)
        # Cancelled or already removed since the list was read: skip.
        if user is None or user.delete_after is None or user.delete_after > now:
            await db.rollback()
            continue
        files = await _remove(db, user_id, now)
        await db.commit()
        for key in files:
            await photos.forget(key)
        removed += 1
    if removed:
        log.info("Removed %d account(s) whose deletion date had passed", removed)
    return removed


async def remind_due_deletions(db: AsyncSession) -> int:
    """Send "Your account will be deleted in 3 days" once to every account that close to its date.
    Returns how many were reminded. Safe to run from several places at once, like purge_due_accounts."""
    now = datetime.now(UTC)
    soon = now + timedelta(days=settings.deletion_reminder_days)
    due_now = (User.delete_after > now) & (User.delete_after <= soon) & User.deletion_reminded_at.is_(None)
    due = (await db.scalars(select(User.id).where(due_now))).all()
    await db.rollback()
    reminded = 0
    for user_id in due:
        await lock_users(db, user_id)
        # Re-check under the lock: cancelled, removed or reminded since the list was read are skipped.
        user = await db.scalar(select(User).where(User.id == user_id, due_now).execution_options(populate_existing=True))
        if user is None or user.delete_after is None:
            await db.rollback()
            continue
        user.deletion_reminded_at = now
        push.notify_deletion_soon(db, user_id, user.delete_after, now)
        await db.commit()
        reminded += 1
    return reminded
