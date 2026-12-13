import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.user import User
from app.schemas.user import LockInfo, MeResponse, PartnerInfo
from app.services import accounts, breakups


async def get_lock(db: AsyncSession, user_id: uuid.UUID) -> LockInfo | None:
    """The user's active lock and partner, or None if single.

    Reads: my active member row -> its relationship -> the other member row -> that user.
    """
    me = aliased(RelationshipMember)
    other = aliased(RelationshipMember)
    stmt = (
        select(Relationship, User)
        .join(me, me.relationship_id == Relationship.id)
        .join(other, (other.relationship_id == Relationship.id) & (other.user_id != user_id))
        .join(User, User.id == other.user_id)
        .where(me.user_id == user_id, me.active)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        return None
    relationship, partner = row
    return LockInfo(
        relationship_id=relationship.id,
        locked_at=relationship.locked_at,
        partner=PartnerInfo(id=partner.id, first_name=partner.first_name, last_name=partner.last_name),
    )


async def get_me(db: AsyncSession, user: User) -> MeResponse:
    return MeResponse(
        id=user.id,
        phone=user.phone,
        first_name=user.first_name,
        last_name=user.last_name,
        created_at=user.created_at,
        lock=await get_lock(db, user.id),
        lock_ended_notice=await breakups.lock_ended_notice(db, user.id),
        deletion=accounts.deletion_info(user),
    )
