"""Version 5 "Together" (versions/version5.md): Right now, Our list, and wishlists.

Locking follows app/services/locks.py: users rows first. Anything that changes a couple's shared data takes
both people's rows (breakups._lock_couple), so two taps at once are handled one after the other.
"""

import asyncio
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import AppError
from app.core.together import MOODS
from app.db.models.photo import PhotoUpload
from app.db.models.relationship import RelationshipMember
from app.db.models.together import Plan, Wish
from app.db.models.user import User
from app.schemas.together import (
    MoodInfo,
    PartnerWishInfo,
    PlanCreate,
    PlanInfo,
    PlanUpdate,
    Who,
    WishCreate,
    WishInfo,
    WishUpdate,
)
from app.services import photos, push
from app.services.breakups import _lock_couple, _not_locked, active_lock
from app.services.locks import lock_users


def _plan_not_found() -> AppError:
    return AppError(404, "PLAN_NOT_FOUND", "This plan is gone.")


def _wish_not_found() -> AppError:
    return AppError(404, "WISH_NOT_FOUND", "This wish is gone.")


def _who(user_id: uuid.UUID | None, me: uuid.UUID) -> Who | None:
    if user_id is None:
        return None
    return "me" if user_id == me else "partner"


# --- Right now ------------------------------------------------------------------------------------


def mood_info(member: RelationshipMember | None, now: datetime) -> MoodInfo | None:
    """A status to show, or None if there is none or it has faded (older than mood_fades_after_hours)."""
    if member is None or member.mood is None or member.mood_set_at is None:
        return None
    if member.mood_set_at < now - timedelta(hours=settings.mood_fades_after_hours):
        return None
    return MoodInfo(mood=member.mood, note=member.mood_note, set_at=member.mood_set_at)  # type: ignore[arg-type]


async def _my_member_row(db: AsyncSession, user_id: uuid.UUID) -> RelationshipMember:
    await lock_users(db, user_id)
    member = await db.scalar(
        select(RelationshipMember)
        .where(RelationshipMember.user_id == user_id, RelationshipMember.active)
        .execution_options(populate_existing=True)
    )
    if member is None:
        await db.rollback()
        raise _not_locked()
    return member


async def set_mood(db: AsyncSession, user: User, mood: str, note: str | None) -> MoodInfo:
    user_id, first_name = user.id, user.first_name
    member = await _my_member_row(db, user_id)
    partner_id = await db.scalar(
        select(RelationshipMember.user_id).where(
            RelationshipMember.relationship_id == member.relationship_id, RelationshipMember.user_id != user_id
        )
    )
    now = datetime.now(UTC)
    member.mood, member.mood_note, member.mood_set_at = mood, note, now
    quiet_until = (member.mood_notified_at or datetime.min.replace(tzinfo=UTC)) + timedelta(
        minutes=settings.mood_notify_every_minutes
    )
    if partner_id is not None and now >= quiet_until:
        member.mood_notified_at = now
        emoji, label = MOODS[mood]
        push.notify_mood(db, partner_id, first_name, emoji, label, note)
    await db.commit()
    return MoodInfo(mood=mood, note=note, set_at=now)  # type: ignore[arg-type]


async def clear_mood(db: AsyncSession, user: User) -> None:
    member = await _my_member_row(db, user.id)
    member.mood = member.mood_note = member.mood_set_at = None
    await db.commit()


# --- Our list -------------------------------------------------------------------------------------


def _plan_info(plan: Plan, me: uuid.UUID) -> PlanInfo:
    return PlanInfo(
        id=plan.id,
        title=plan.title,
        kind=plan.kind,  # type: ignore[arg-type]
        added_by=_who(plan.added_by, me),
        created_at=plan.created_at,
        done_at=plan.done_at,
        done_by=_who(plan.done_by, me),
    )


async def list_plans(db: AsyncSession, user: User) -> list[PlanInfo]:
    found = await active_lock(db, user.id)
    if found is None:
        raise _not_locked()
    plans = await db.scalars(
        select(Plan)
        .where(Plan.relationship_id == found[0])
        .order_by(Plan.done_at.is_not(None), Plan.done_at.desc(), Plan.created_at.desc())
    )
    return [_plan_info(p, user.id) for p in plans]


async def add_plan(db: AsyncSession, user: User, body: PlanCreate) -> PlanInfo:
    user_id, first_name = user.id, user.first_name
    relationship_id, partner_id = await _lock_couple(db, user_id)
    count = await db.scalar(select(func.count()).select_from(Plan).where(Plan.relationship_id == relationship_id))
    if (count or 0) >= settings.max_plans:
        await db.rollback()
        raise AppError(409, "TOO_MANY_PLANS", f"Your list is full ({settings.max_plans} plans). Clear some first.")
    plan = Plan(relationship_id=relationship_id, title=body.title, kind=body.kind, added_by=user_id)
    db.add(plan)
    push.notify_plan_added(db, partner_id, first_name, body.title)
    await db.commit()
    await db.refresh(plan)
    return _plan_info(plan, user_id)


async def _locked_plan(db: AsyncSession, user_id: uuid.UUID, plan_id: uuid.UUID) -> tuple[Plan, uuid.UUID]:
    relationship_id, partner_id = await _lock_couple(db, user_id)
    plan = await db.scalar(
        select(Plan)
        .where(Plan.id == plan_id, Plan.relationship_id == relationship_id)
        .execution_options(populate_existing=True)
    )
    if plan is None:  # gone, or another couple's
        await db.rollback()
        raise _plan_not_found()
    return plan, partner_id


async def update_plan(db: AsyncSession, user: User, plan_id: uuid.UUID, body: PlanUpdate) -> PlanInfo:
    user_id, first_name = user.id, user.first_name
    plan, partner_id = await _locked_plan(db, user_id, plan_id)
    if body.title is not None:
        plan.title = body.title
    if body.kind is not None:
        plan.kind = body.kind
    if body.done is True and plan.done_at is None:
        plan.done_at, plan.done_by = datetime.now(UTC), user_id
        push.notify_plan_done(db, partner_id, first_name, plan.title)
    elif body.done is False:
        plan.done_at = plan.done_by = None
    await db.commit()
    await db.refresh(plan)
    return _plan_info(plan, user_id)


async def delete_plan(db: AsyncSession, user: User, plan_id: uuid.UUID) -> None:
    plan, _ = await _locked_plan(db, user.id, plan_id)
    await db.delete(plan)
    await db.commit()


# --- Wishlists ------------------------------------------------------------------------------------


def _wish_info(wish: Wish) -> WishInfo:
    return WishInfo(
        id=wish.id,
        title=wish.title,
        link=wish.link,
        price=wish.price,
        note=wish.note,
        starred=wish.starred,
        photo_url=photos.link(wish.photo_key) if wish.photo_key else None,
        received_at=wish.received_at,
        created_at=wish.created_at,
    )


def _wish_order() -> tuple:  # type: ignore[type-arg]
    return (Wish.received_at.is_not(None), case((Wish.starred, 0), else_=1), Wish.created_at.desc())


async def list_my_wishes(db: AsyncSession, user: User) -> list[WishInfo]:
    """Your own list. Never says whether your partner is getting you something."""
    wishes = await db.scalars(select(Wish).where(Wish.user_id == user.id).order_by(*_wish_order()))
    return [_wish_info(w) for w in wishes]


async def list_partner_wishes(db: AsyncSession, user: User) -> list[PartnerWishInfo]:
    found = await active_lock(db, user.id)
    if found is None:
        raise _not_locked()
    relationship_id, partner_id = found
    wishes = await db.scalars(select(Wish).where(Wish.user_id == partner_id).order_by(*_wish_order()))
    return [
        PartnerWishInfo(**_wish_info(w).model_dump(), claimed_by_me=w.claimed_in == relationship_id) for w in wishes
    ]


async def add_wish(db: AsyncSession, user: User, body: WishCreate) -> WishInfo:
    user_id, first_name = user.id, user.first_name
    await lock_users(db, user_id)
    count = await db.scalar(select(func.count()).select_from(Wish).where(Wish.user_id == user_id))
    if (count or 0) >= settings.max_wishes:
        await db.rollback()
        raise AppError(409, "TOO_MANY_WISHES", f"Your wishlist is full ({settings.max_wishes} wishes).")
    wish = Wish(
        user_id=user_id,
        title=body.title,
        link=str(body.link) if body.link else None,
        price=body.price,
        note=body.note,
        starred=body.starred,
    )
    db.add(wish)
    found = await active_lock(db, user_id)
    if found is not None:
        push.notify_wish_added(db, found[1], first_name, body.title)
    await db.commit()
    await db.refresh(wish)
    return _wish_info(wish)


async def _my_locked_wish(db: AsyncSession, user_id: uuid.UUID, wish_id: uuid.UUID) -> Wish:
    await lock_users(db, user_id)
    wish = await db.scalar(
        select(Wish).where(Wish.id == wish_id, Wish.user_id == user_id).execution_options(populate_existing=True)
    )
    if wish is None:  # gone, or someone else's
        await db.rollback()
        raise _wish_not_found()
    return wish


async def update_wish(db: AsyncSession, user: User, wish_id: uuid.UUID, body: WishUpdate) -> WishInfo:
    wish = await _my_locked_wish(db, user.id, wish_id)
    sent = body.model_fields_set
    if body.title is not None:
        wish.title = body.title
    if "link" in sent:
        wish.link = str(body.link) if body.link else None
    if "price" in sent:
        wish.price = body.price
    if "note" in sent:
        wish.note = body.note
    if body.starred is not None:
        wish.starred = body.starred
    if body.received is True and wish.received_at is None:
        wish.received_at = datetime.now(UTC)
    elif body.received is False:
        wish.received_at = None
    await db.commit()
    await db.refresh(wish)
    return _wish_info(wish)


async def delete_wish(db: AsyncSession, user: User, wish_id: uuid.UUID) -> None:
    wish = await _my_locked_wish(db, user.id, wish_id)
    key = wish.photo_key
    await db.delete(wish)
    await db.commit()
    await photos.forget(key)


async def set_wish_photo(db: AsyncSession, user: User, wish_id: uuid.UUID, data: bytes) -> WishInfo:
    user_id = user.id
    clean = await asyncio.to_thread(photos.clean_photo, data)
    wish = await _my_locked_wish(db, user_id, wish_id)
    now = datetime.now(UTC)
    recent = select(func.count()).where(
        PhotoUpload.user_id == user_id,
        PhotoUpload.kind == "wish",
        PhotoUpload.created_at > now - timedelta(hours=1),
    )
    if (await db.scalar(recent) or 0) >= settings.wish_photo_uploads_per_hour:
        await db.rollback()
        raise AppError(429, "TOO_MANY_PHOTO_UPLOADS", "You've added a lot of photos. Try again later.")
    key = f"{secrets.token_urlsafe(18)}.jpg"
    await asyncio.to_thread(photos.store.save, key, clean)
    old, wish.photo_key = wish.photo_key, key
    db.add(PhotoUpload(user_id=user_id, kind="wish", created_at=now))
    try:
        await db.commit()
    except BaseException:
        photos.forget_file(key)  # not awaited: this may be a cancellation, and the file must still go
        raise
    await photos.forget(old)
    await db.refresh(wish)
    return _wish_info(wish)


async def remove_wish_photo(db: AsyncSession, user: User, wish_id: uuid.UUID) -> WishInfo:
    wish = await _my_locked_wish(db, user.id, wish_id)
    old, wish.photo_key = wish.photo_key, None
    await db.commit()
    await photos.forget(old)
    await db.refresh(wish)
    return _wish_info(wish)


async def _partner_locked_wish(db: AsyncSession, user_id: uuid.UUID, wish_id: uuid.UUID) -> tuple[Wish, uuid.UUID]:
    relationship_id, partner_id = await _lock_couple(db, user_id)
    wish = await db.scalar(
        select(Wish).where(Wish.id == wish_id, Wish.user_id == partner_id).execution_options(populate_existing=True)
    )
    if wish is None:
        await db.rollback()
        raise _wish_not_found()
    return wish, relationship_id


async def claim_wish(db: AsyncSession, user: User, wish_id: uuid.UUID) -> None:
    """"I'll get this". Only the claimer ever sees it."""
    wish, relationship_id = await _partner_locked_wish(db, user.id, wish_id)
    wish.claimed_in = relationship_id
    await db.commit()


async def unclaim_wish(db: AsyncSession, user: User, wish_id: uuid.UUID) -> None:
    wish, relationship_id = await _partner_locked_wish(db, user.id, wish_id)
    if wish.claimed_in == relationship_id:
        wish.claimed_in = None
    await db.commit()


async def wish_photo_keys(db: AsyncSession, user_id: uuid.UUID) -> list[str]:
    """For removing an account: the files to delete once the removal is saved."""
    keys = await db.scalars(select(Wish.photo_key).where(Wish.user_id == user_id, Wish.photo_key.is_not(None)))
    return [k for k in keys if k]


