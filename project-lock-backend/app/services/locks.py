"""Row locking rules shared by everything that changes who is locked.

Deadlock rule for the whole app: when a transaction needs several rows locked, it locks `users` rows first
(always sorted by id), and `invites` or `breakup_requests` rows after. Two transactions that follow the same order can make each
other wait, but can never wait on each other in a circle.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models.user import User
from app.schemas.user import LockInfo


async def lock_users(db: AsyncSession, *user_ids: uuid.UUID) -> None:
    """SELECT ... FOR UPDATE on the users' rows, in id order. Held until the transaction ends.

    Every action that can change someone's lock state (create invite, accept, end a lock) takes this first,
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
