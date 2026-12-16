"""Invites: create, view, accept (the lock transaction), decline, cancel.

Locking order follows app/services/locks.py: users rows first (sorted), then invite rows.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import settings
from app.core.errors import AppError
from app.db.models.invite import Invite
from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.user import User
from app.schemas.invite import (
    CannotAcceptReason,
    CurrentInviteResponse,
    InviteCreatedResponse,
    InviteStatus,
    InviteViewResponse,
    MyInvite,
)
from app.schemas.user import LockInfo, UserSummary
from app.services import push
from app.services.accounts import deletion_pending
from app.services.locks import already_locked, lock_users
from app.services.users import get_lock


def effective_status(invite: Invite, now: datetime) -> InviteStatus:
    if invite.status == "pending" and invite.expires_at <= now:
        return "expired"
    return invite.status  # type: ignore[return-value]


def _summary(user: User) -> UserSummary:
    return UserSummary(id=user.id, first_name=user.first_name, last_name=user.last_name)


def _not_found() -> AppError:
    return AppError(404, "INVITE_NOT_FOUND", "This invite link is not valid.")


def _own_invite() -> AppError:
    return AppError(409, "OWN_INVITE", "This is your invite. Send it to the person you want to lock in with.")


def _closed() -> AppError:
    return AppError(409, "INVITE_CLOSED", "This invite is no longer valid.")


def _expired() -> AppError:
    return AppError(410, "INVITE_EXPIRED", "This invite has expired. Ask for a new one.")


async def _find_by_token(db: AsyncSession, token: str, *, for_update: bool = False) -> Invite | None:
    stmt = select(Invite).where(Invite.token_hash == security.hash_token(token))
    if for_update:
        # populate_existing: overwrite the copy already loaded in this session with the fresh, locked row.
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return await db.scalar(stmt)


# --- Sender side ------------------------------------------------------------------------------


async def create_invite(db: AsyncSession, user: User) -> InviteCreatedResponse:
    await lock_users(db, user.id)  # waits for any accept involving this user to finish first
    await db.refresh(user)  # read deletion state under the lock
    if user.delete_after is not None:
        raise deletion_pending()
    if (lock := await get_lock(db, user.id)) is not None:
        raise already_locked(lock)

    now = datetime.now(UTC)
    # At most one open invite per sender: the new one replaces the old.
    await db.execute(
        update(Invite)
        .where(Invite.sender_id == user.id, Invite.status == "pending")
        .values(status="cancelled", resolved_at=now)
    )
    token, token_hash = security.new_opaque_token()
    invite = Invite(
        sender_id=user.id,
        token_hash=token_hash,
        expires_at=now + timedelta(hours=settings.invite_ttl_hours),
    )
    db.add(invite)
    await db.flush()
    await db.refresh(invite)  # load created_at and status defaults from the database
    await db.commit()
    return InviteCreatedResponse(
        id=invite.id,
        token=token,
        link=settings.invite_link_base + token,
        status=effective_status(invite, now),
        expires_at=invite.expires_at,
        created_at=invite.created_at,
    )


async def _my_invite(db: AsyncSession, invite: Invite, now: datetime) -> MyInvite:
    responder = await db.get(User, invite.responder_id) if invite.responder_id else None
    return MyInvite(
        id=invite.id,
        status=effective_status(invite, now),
        expires_at=invite.expires_at,
        created_at=invite.created_at,
        resolved_at=invite.resolved_at,
        responder=_summary(responder) if responder else None,
    )


async def get_current_invite(db: AsyncSession, user: User) -> CurrentInviteResponse:
    invite = await db.scalar(
        select(Invite).where(Invite.sender_id == user.id).order_by(Invite.created_at.desc(), Invite.id).limit(1)
    )
    if invite is None:
        return CurrentInviteResponse(invite=None)
    return CurrentInviteResponse(invite=await _my_invite(db, invite, datetime.now(UTC)))


async def cancel_current_invite(db: AsyncSession, user: User) -> MyInvite:
    await lock_users(db, user.id)
    now = datetime.now(UTC)
    invite = await db.scalar(
        select(Invite).where(Invite.sender_id == user.id, Invite.status == "pending").with_for_update()
    )
    if invite is None or effective_status(invite, now) == "expired":
        raise AppError(409, "NO_PENDING_INVITE", "You have no open invite to cancel.")
    invite.status = "cancelled"
    invite.resolved_at = now
    await db.commit()
    return await _my_invite(db, invite, now)


# --- Receiver side ----------------------------------------------------------------------------


async def view_invite(db: AsyncSession, user: User, token: str) -> InviteViewResponse:
    invite = await _find_by_token(db, token)
    if invite is None:
        raise _not_found()
    sender = await db.get(User, invite.sender_id)
    assert sender is not None
    now = datetime.now(UTC)
    status = effective_status(invite, now)

    reason: CannotAcceptReason | None = None
    if invite.sender_id == user.id:
        reason = "own_invite"
    elif await get_lock(db, user.id) is not None:
        reason = "you_are_locked"
    elif user.delete_after is not None:
        reason = "deletion_pending"
    elif status == "expired":
        reason = "expired"
    elif status != "pending":
        reason = "closed"
    elif await get_lock(db, sender.id) is not None:
        reason = "sender_is_locked"

    return InviteViewResponse(
        status=status,
        sender=_summary(sender),
        expires_at=invite.expires_at,
        can_accept=reason is None,
        reason=reason,
    )


async def accept_invite(db: AsyncSession, user: User, token: str) -> LockInfo:
    """The lock transaction. See technical-doc/database.md, "The accept transaction"."""
    # 1. Find the invite without locking it, just to learn who the sender is.
    invite = await _find_by_token(db, token)
    if invite is None:
        raise _not_found()
    if invite.sender_id == user.id:
        raise _own_invite()

    # 2. Lock both people (sorted), then the invite. Anything that changed since step 1 is seen now.
    await lock_users(db, invite.sender_id, user.id)
    invite = await _find_by_token(db, token, for_update=True)
    assert invite is not None  # invites are never deleted

    # 3. Re-check everything under the locks.
    my_lock = await get_lock(db, user.id)
    if invite.status == "accepted" and invite.responder_id == user.id and my_lock is not None:
        return my_lock  # a double tap or a retry: same answer as the first time
    if my_lock is not None:
        raise already_locked(my_lock)
    await db.refresh(user)  # read deletion state under the lock
    if user.delete_after is not None:
        raise deletion_pending()
    now = datetime.now(UTC)
    status = effective_status(invite, now)
    if status == "expired":
        raise _expired()
    if status != "pending":
        raise _closed()
    if await get_lock(db, invite.sender_id) is not None:
        raise _closed()  # cannot normally happen: locking supersedes the sender's open invites

    # 4. Create the lock.
    relationship = Relationship(locked_at=now)
    db.add(relationship)
    await db.flush()
    db.add_all(
        [
            RelationshipMember(relationship_id=relationship.id, user_id=invite.sender_id, active=True),
            RelationshipMember(relationship_id=relationship.id, user_id=user.id, active=True),
        ]
    )

    # 5. Close this invite, and 6. every other open invite from either person.
    invite.status = "accepted"
    invite.responder_id = user.id
    invite.relationship_id = relationship.id
    invite.resolved_at = now
    await db.execute(
        update(Invite)
        .where(
            Invite.sender_id.in_([invite.sender_id, user.id]),
            Invite.status == "pending",
            Invite.id != invite.id,
        )
        .values(status="superseded", resolved_at=now)
    )
    push.notify_invite_accepted(db, invite.sender_id, by=user.first_name)

    # 7. Commit. The partial unique index on relationship_members is the safety net if a check above
    # was ever wrong: the insert fails instead of putting someone in two locks.
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise AppError(409, "ALREADY_LOCKED", "You're already locked.") from exc

    lock = await get_lock(db, user.id)
    assert lock is not None
    return lock


async def decline_invite(db: AsyncSession, user: User, token: str) -> None:
    invite = await _find_by_token(db, token, for_update=True)
    if invite is None:
        raise _not_found()
    if invite.sender_id == user.id:
        raise _own_invite()
    if invite.status == "declined" and invite.responder_id == user.id:
        return  # already declined by me: nothing to do
    now = datetime.now(UTC)
    status = effective_status(invite, now)
    if status == "expired":
        raise _expired()
    if status != "pending":
        raise _closed()
    invite.status = "declined"
    invite.responder_id = user.id
    invite.resolved_at = now
    push.notify_invite_declined(db, invite.sender_id, by=user.first_name)
    await db.commit()

