"""Ending a lock (alone or together), the "your lock ended" notice, and history.

Locking order follows app/services/locks.py: users rows first (sorted), then breakup_requests rows.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core import security
from app.core.config import settings
from app.core.errors import AppError
from app.db.models.breakup_request import BreakupRequest
from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.user import User
from app.schemas.lock import (
    BreakupRequestCreated,
    BreakupStatus,
    BreakupViewResponse,
    CannotAgreeReason,
    CurrentBreakupRequestResponse,
    EndedBy,
    HistoryEntry,
    MyBreakupRequest,
)
from app.schemas.user import UserSummary
from app.services import push
from app.services.locks import lock_users

# --- Errors -----------------------------------------------------------------------------------


def _not_locked() -> AppError:
    return AppError(409, "NOT_LOCKED", "You're not locked with anyone.")


def _link_not_found() -> AppError:
    return AppError(404, "BREAKUP_LINK_NOT_FOUND", "This link is not valid.")


def _own_link() -> AppError:
    return AppError(409, "OWN_BREAKUP_LINK", "This is your link. Send it to your partner.")


def _not_for_you() -> AppError:
    return AppError(403, "BREAKUP_NOT_FOR_YOU", "This link isn't for you.")


def _lock_ended() -> AppError:
    return AppError(409, "LOCK_ALREADY_ENDED", "This lock has already ended.")


def _link_expired() -> AppError:
    return AppError(410, "BREAKUP_LINK_EXPIRED", "This link has expired.")


def _link_closed() -> AppError:
    return AppError(409, "BREAKUP_LINK_CLOSED", "This link is no longer valid.")


# --- Reading ----------------------------------------------------------------------------------


def effective_status(request: BreakupRequest, now: datetime) -> BreakupStatus:
    if request.status == "pending" and request.expires_at <= now:
        return "expired"
    return request.status  # type: ignore[return-value]


def _ended_by(relationship: Relationship, viewer_id: uuid.UUID) -> EndedBy | None:
    if relationship.status == "active":
        return None
    if relationship.end_reason == "together":
        return "both"
    return "me" if relationship.ended_by == viewer_id else "partner"


async def _entry(db: AsyncSession, relationship: Relationship, viewer_id: uuid.UUID) -> HistoryEntry:
    partner = await db.scalar(
        select(User)
        .join(RelationshipMember, RelationshipMember.user_id == User.id)
        .where(RelationshipMember.relationship_id == relationship.id, User.id != viewer_id)
    )
    return HistoryEntry(
        relationship_id=relationship.id,
        partner=UserSummary(id=partner.id, first_name=partner.first_name, last_name=partner.last_name)
        if partner
        else None,
        locked_at=relationship.locked_at,
        ended_at=relationship.ended_at,
        ended_by=_ended_by(relationship, viewer_id),
    )


async def active_lock(db: AsyncSession, user_id: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID] | None:
    """(relationship id, partner id) of the user's active lock, or None."""
    me = aliased(RelationshipMember)
    other = aliased(RelationshipMember)
    row = (
        await db.execute(
            select(me.relationship_id, other.user_id)
            .join(other, (other.relationship_id == me.relationship_id) & (other.user_id != me.user_id))
            .where(me.user_id == user_id, me.active)
        )
    ).first()
    return (row[0], row[1]) if row else None


async def _lock_couple(db: AsyncSession, user_id: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID]:
    """Lock both people of the user's active lock, then return (relationship id, partner id).

    The partner is learned before taking the locks, so the lock is read again afterwards: if it ended
    in between (the partner ended it at the same moment), this raises NOT_LOCKED.
    """
    found = await active_lock(db, user_id)
    if found is None:
        raise _not_locked()
    await lock_users(db, user_id, found[1])
    if await active_lock(db, user_id) != found:
        raise _not_locked()
    return found


async def history(db: AsyncSession, user_id: uuid.UUID) -> list[HistoryEntry]:
    relationships = (
        await db.scalars(
            select(Relationship)
            .join(RelationshipMember, RelationshipMember.relationship_id == Relationship.id)
            .where(RelationshipMember.user_id == user_id)
            .order_by(Relationship.locked_at.desc(), Relationship.id)
        )
    ).all()
    return [await _entry(db, r, user_id) for r in relationships]


async def lock_ended_notice(db: AsyncSession, user_id: uuid.UUID) -> HistoryEntry | None:
    """The latest lock that ended without this user being shown it yet ("Alice ended your lock.")."""
    relationship = await db.scalar(
        select(Relationship)
        .join(RelationshipMember, RelationshipMember.relationship_id == Relationship.id)
        .where(
            RelationshipMember.user_id == user_id,
            Relationship.status == "ended",
            RelationshipMember.end_seen_at.is_(None),
        )
        .order_by(Relationship.ended_at.desc())
        .limit(1)
    )
    return await _entry(db, relationship, user_id) if relationship else None


async def dismiss_lock_ended_notice(db: AsyncSession, user_id: uuid.UUID, relationship_id: uuid.UUID) -> None:
    """Mark that notice, and any older unseen one, as shown. Repeating it does nothing."""
    ended_at = await db.scalar(select(Relationship.ended_at).where(Relationship.id == relationship_id))
    if ended_at is None:
        return
    unseen = select(Relationship.id).where(Relationship.status == "ended", Relationship.ended_at <= ended_at)
    await db.execute(
        update(RelationshipMember)
        .where(
            RelationshipMember.user_id == user_id,
            RelationshipMember.end_seen_at.is_(None),
            RelationshipMember.relationship_id.in_(unseen),
        )
        .values(end_seen_at=datetime.now(UTC))
    )
    await db.commit()


# --- Ending -----------------------------------------------------------------------------------


async def end_relationship(
    db: AsyncSession,
    relationship_id: uuid.UUID,
    *,
    reason: str,
    ended_by: uuid.UUID | None,
    seen_by: uuid.UUID,
    now: datetime,
) -> None:
    """End a lock. The caller holds both people's row locks and commits.

    `seen_by` already knows it ended (they did it), so only the other person gets the notice.
    """
    await db.execute(
        update(Relationship)
        .where(Relationship.id == relationship_id)
        .values(status="ended", ended_at=now, end_reason=reason, ended_by=ended_by)
    )
    await db.execute(
        update(RelationshipMember)
        .where(RelationshipMember.relationship_id == relationship_id)
        .values(active=False)
    )
    await db.execute(
        update(RelationshipMember)
        .where(RelationshipMember.relationship_id == relationship_id, RelationshipMember.user_id == seen_by)
        .values(end_seen_at=now)
    )
    # Any open "end together" link on this lock can no longer be used.
    await db.execute(
        update(BreakupRequest)
        .where(BreakupRequest.relationship_id == relationship_id, BreakupRequest.status == "pending")
        .values(status="superseded", resolved_at=now)
    )


async def end_lock_alone(db: AsyncSession, user: User) -> HistoryEntry:
    relationship_id, partner_id = await _lock_couple(db, user.id)
    await end_relationship(
        db, relationship_id, reason="solo", ended_by=user.id, seen_by=user.id, now=datetime.now(UTC)
    )
    push.notify_lock_ended(db, partner_id, by=user.first_name)
    await db.commit()
    relationship = await db.get(Relationship, relationship_id, populate_existing=True)
    assert relationship is not None
    return await _entry(db, relationship, user.id)


# --- Ending together: the asking side -----------------------------------------------------------


def _my_request(request: BreakupRequest, user_id: uuid.UUID, now: datetime) -> MyBreakupRequest:
    return MyBreakupRequest(
        id=request.id,
        status=effective_status(request, now),
        created_by_me=request.sender_id == user_id,
        expires_at=request.expires_at,
        created_at=request.created_at,
        resolved_at=request.resolved_at,
    )


async def create_breakup_request(db: AsyncSession, user: User) -> BreakupRequestCreated:
    relationship_id, partner_id = await _lock_couple(db, user.id)
    now = datetime.now(UTC)
    # One open request per lock: a new one (from either person) replaces the old.
    await db.execute(
        update(BreakupRequest)
        .where(BreakupRequest.relationship_id == relationship_id, BreakupRequest.status == "pending")
        .values(status="cancelled", resolved_at=now)
    )
    token, token_hash = security.new_opaque_token()
    request = BreakupRequest(
        relationship_id=relationship_id,
        sender_id=user.id,
        token_hash=token_hash,
        expires_at=now + timedelta(hours=settings.invite_ttl_hours),
    )
    db.add(request)
    await db.flush()
    await db.refresh(request)
    push.notify_breakup_requested(db, partner_id, by=user.first_name)
    await db.commit()
    return BreakupRequestCreated(
        id=request.id,
        token=token,
        link=settings.breakup_link_base + token,
        status=effective_status(request, now),
        expires_at=request.expires_at,
        created_at=request.created_at,
    )


async def current_breakup_request(db: AsyncSession, user: User) -> CurrentBreakupRequestResponse:
    found = await active_lock(db, user.id)
    if found is None:
        return CurrentBreakupRequestResponse(request=None)
    request = await db.scalar(
        select(BreakupRequest)
        .where(BreakupRequest.relationship_id == found[0])
        .order_by(BreakupRequest.created_at.desc(), BreakupRequest.id)
        .limit(1)
    )
    if request is None:
        return CurrentBreakupRequestResponse(request=None)
    return CurrentBreakupRequestResponse(request=_my_request(request, user.id, datetime.now(UTC)))


async def cancel_breakup_request(db: AsyncSession, user: User) -> MyBreakupRequest:
    relationship_id, _ = await _lock_couple(db, user.id)
    now = datetime.now(UTC)
    request = await db.scalar(
        select(BreakupRequest)
        .where(
            BreakupRequest.relationship_id == relationship_id,
            BreakupRequest.sender_id == user.id,
            BreakupRequest.status == "pending",
        )
        .with_for_update()
    )
    if request is None or effective_status(request, now) == "expired":
        raise AppError(409, "NO_PENDING_BREAKUP_REQUEST", "You have no open request to cancel.")
    request.status = "cancelled"
    request.resolved_at = now
    await db.commit()
    return _my_request(request, user.id, now)


# --- Ending together: the partner's side ---------------------------------------------------------


async def _find_by_token(db: AsyncSession, token: str, *, for_update: bool = False) -> BreakupRequest | None:
    stmt = select(BreakupRequest).where(BreakupRequest.token_hash == security.hash_token(token))
    if for_update:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return await db.scalar(stmt)


async def _is_member(db: AsyncSession, relationship_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    found = await db.scalar(
        select(RelationshipMember.user_id).where(
            RelationshipMember.relationship_id == relationship_id, RelationshipMember.user_id == user_id
        )
    )
    return found is not None


async def view_breakup(db: AsyncSession, user: User, token: str) -> BreakupViewResponse:
    request = await _find_by_token(db, token)
    if request is None:
        raise _link_not_found()
    sender = await db.get(User, request.sender_id)
    assert sender is not None
    relationship = await db.get(Relationship, request.relationship_id)
    assert relationship is not None
    status = effective_status(request, datetime.now(UTC))

    reason: CannotAgreeReason | None = None
    if request.sender_id == user.id:
        reason = "own_link"
    elif not await _is_member(db, request.relationship_id, user.id):
        reason = "not_for_you"
    elif relationship.status == "ended":
        reason = "lock_ended"
    elif status == "expired":
        reason = "expired"
    elif status != "pending":
        reason = "closed"

    return BreakupViewResponse(
        status=status,
        sender=UserSummary(id=sender.id, first_name=sender.first_name, last_name=sender.last_name),
        expires_at=request.expires_at,
        can_agree=reason is None,
        reason=reason,
    )


async def _check_partner(db: AsyncSession, request: BreakupRequest | None, user: User) -> BreakupRequest:
    if request is None:
        raise _link_not_found()
    if request.sender_id == user.id:
        raise _own_link()
    if not await _is_member(db, request.relationship_id, user.id):
        raise _not_for_you()
    return request


async def agree_breakup(db: AsyncSession, user: User, token: str) -> HistoryEntry:
    request = await _check_partner(db, await _find_by_token(db, token), user)

    # Lock both people (sorted), then the request. Anything that changed meanwhile is seen now.
    await lock_users(db, request.sender_id, user.id)
    request = await _find_by_token(db, token, for_update=True)
    assert request is not None
    relationship = await db.get(Relationship, request.relationship_id, populate_existing=True)
    assert relationship is not None

    if request.status == "agreed":
        return await _entry(db, relationship, user.id)  # a double tap or a retry: same answer
    if relationship.status == "ended":
        raise _lock_ended()
    now = datetime.now(UTC)
    status = effective_status(request, now)
    if status == "expired":
        raise _link_expired()
    if status != "pending":
        raise _link_closed()

    request.status = "agreed"
    request.resolved_at = now
    await end_relationship(db, relationship.id, reason="together", ended_by=None, seen_by=user.id, now=now)
    push.notify_breakup_agreed(db, request.sender_id, by=user.first_name)
    await db.commit()
    await db.refresh(relationship)
    return await _entry(db, relationship, user.id)


async def decline_breakup(db: AsyncSession, user: User, token: str) -> None:
    request = await _check_partner(db, await _find_by_token(db, token, for_update=True), user)
    if request.status == "declined":
        return  # already declined: nothing to do
    relationship = await db.get(Relationship, request.relationship_id)
    assert relationship is not None
    if relationship.status == "ended":
        raise _lock_ended()
    now = datetime.now(UTC)
    status = effective_status(request, now)
    if status == "expired":
        raise _link_expired()
    if status != "pending":
        raise _link_closed()
    request.status = "declined"
    request.resolved_at = now
    push.notify_breakup_declined(db, request.sender_id, by=user.first_name)
    await db.commit()
