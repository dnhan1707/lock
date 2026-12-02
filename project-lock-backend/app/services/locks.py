"""Row locking rules and the end of a lock.

Deadlock rule for the whole app: when a transaction needs several rows locked, it locks `users` rows first
(always sorted by id), and `invites` rows after. Two transactions that follow the same order can make each
other wait, but can never wait on each other in a circle.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.user import User
from app.schemas.user import LockInfo


async def lock_users(db: AsyncSession, *user_ids: uuid.UUID) -> None:
    """SELECT ... FOR UPDATE on the users' rows, in id order. Held until the transaction ends.

    Every action that can change someone's lock state (create invite, accept, unlock) takes this first,
    so two such actions on the same person run one after the other, never interleaved.
    """
    await db.execute(select(User.id).where(User.id.in_(user_ids)).order_by(User.id).with_for_update())


def already_locked(lock: LockInfo) -> AppError:
    return AppError(
        409,
        "ALREADY_LOCKED",
        f"You're already locked with {lock.partner.first_name}.",
        details={"partner": lock.partner.model_dump(mode="json")},
    )


async def unlock(db: AsyncSession, user_id: uuid.UUID) -> None:
    """End the user's active lock. Dev only in v1 (breakups come in a later version)."""
    await lock_users(db, user_id)
    relationship_id = await db.scalar(
        select(RelationshipMember.relationship_id).where(
            RelationshipMember.user_id == user_id, RelationshipMember.active
        )
    )
    if relationship_id is None:
        raise AppError(409, "NOT_LOCKED", "You're not locked with anyone.")

    await db.execute(
        update(Relationship)
        .where(Relationship.id == relationship_id)
        .values(status="ended", ended_at=datetime.now(UTC))
    )
    await db.execute(
        update(RelationshipMember).where(RelationshipMember.relationship_id == relationship_id).values(active=False)
    )
    await db.commit()
