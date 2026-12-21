import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.user import User
from app.schemas.user import LockInfo, MeResponse, PartnerInfo
from app.core.errors import AppError
from app.services import accounts, breakups, photos, together, verification
from app.services.locks import lock_users
from app.services.verification import CodeSentResponse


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
    members = {
        m.user_id: m
        for m in await db.scalars(
            select(RelationshipMember).where(RelationshipMember.relationship_id == relationship.id)
        )
    }
    now = datetime.now(UTC)
    return LockInfo(
        relationship_id=relationship.id,
        locked_at=relationship.locked_at,
        partner=PartnerInfo(
            id=partner.id,
            first_name=partner.first_name,
            last_name=partner.last_name,
            photo_url=photos.shared_link(partner),
        ),
        my_mood=together.mood_info(members.get(user_id), now),
        partner_mood=together.mood_info(members.get(partner.id), now),
    )


async def get_me(db: AsyncSession, user: User) -> MeResponse:
    return MeResponse(
        id=user.id,
        phone=user.phone,
        first_name=user.first_name,
        last_name=user.last_name,
        created_at=user.created_at,
        phone_verified=user.phone_verified_at is not None,
        lock=await get_lock(db, user.id),
        lock_ended_notice=await breakups.lock_ended_notice(db, user.id),
        deletion=accounts.deletion_info(user),
        photo_url=photos.own_link(user),
        share_photo=user.share_photo,
    )


# Verifying an existing account's number (accounts made before Version 3).


async def request_phone_verification(db: AsyncSession, user: User) -> CodeSentResponse:
    if user.phone_verified_at is not None:
        raise AppError(409, "PHONE_ALREADY_VERIFIED", "Your phone number is already verified.")
    await verification.request_code(db, user.phone, "verify")
    return verification.code_sent()


async def verify_phone(db: AsyncSession, user: User, code: str) -> None:
    """Enter the code. Already verified (a double tap) succeeds without checking."""
    user_id, phone = user.id, user.phone
    await lock_users(db, user_id)  # user row before code row, like everywhere else
    fresh = await db.get(User, user_id, populate_existing=True)
    if fresh is None or fresh.phone_verified_at is not None:
        await db.rollback()
        return
    if not await verification.check_code(db, phone, "verify", code):
        await db.rollback()
        raise verification.invalid_code()
    fresh.phone_verified_at = datetime.now(UTC)
    await db.commit()
