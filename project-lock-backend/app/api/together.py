"""Version 5 "Together" (versions/version5.md): Right now, Our list, and wishlists.

Everything about the couple needs a lock (409 NOT_LOCKED otherwise). Your own wishlist works any time.
"""

import uuid

from fastapi import APIRouter, Request, status

from app.api.deps import DbSession, VerifiedUser
from app.api.photos import IMAGE_BODY, read_body
from app.schemas.together import (
    MoodInfo,
    MoodRequest,
    PartnerWishesResponse,
    PlanCreate,
    PlanInfo,
    PlansResponse,
    PlanUpdate,
    WishCreate,
    WishesResponse,
    WishInfo,
    WishUpdate,
)
from app.services import together as service

router = APIRouter(tags=["together"])


# --- Right now ------------------------------------------------------------------------------------


@router.put("/lock/mood")
async def set_mood(body: MoodRequest, user: VerifiedUser, db: DbSession) -> MoodInfo:
    """Tell your partner what you're up to. They see it on their home (GET /me → lock.partner_mood) and get a
    notification, at most one every 10 minutes."""
    return await service.set_mood(db, user, body.mood, body.note)


@router.delete("/lock/mood", status_code=status.HTTP_204_NO_CONTENT)
async def clear_mood(user: VerifiedUser, db: DbSession) -> None:
    """Clear your status. Never notifies."""
    await service.clear_mood(db, user)


# --- Our list -------------------------------------------------------------------------------------


@router.get("/lock/plans")
async def list_plans(user: VerifiedUser, db: DbSession) -> PlansResponse:
    return PlansResponse(plans=await service.list_plans(db, user))


@router.post("/lock/plans", status_code=status.HTTP_201_CREATED)
async def add_plan(body: PlanCreate, user: VerifiedUser, db: DbSession) -> PlanInfo:
    """Add a plan to the shared list. Your partner is notified."""
    return await service.add_plan(db, user, body)


@router.patch("/lock/plans/{plan_id}")
async def update_plan(plan_id: uuid.UUID, body: PlanUpdate, user: VerifiedUser, db: DbSession) -> PlanInfo:
    """Rename, change the kind, or tick off (`done: true`, your partner is notified) / bring back (`done: false`)."""
    return await service.update_plan(db, user, plan_id, body)


@router.delete("/lock/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_plan(plan_id: uuid.UUID, user: VerifiedUser, db: DbSession) -> None:
    await service.delete_plan(db, user, plan_id)


# --- Your wishlist --------------------------------------------------------------------------------


@router.get("/wishlist")
async def list_my_wishes(user: VerifiedUser, db: DbSession) -> WishesResponse:
    """Your own wishlist. It never tells you whether your partner is getting you something."""
    return WishesResponse(wishes=await service.list_my_wishes(db, user))


@router.post("/wishlist", status_code=status.HTTP_201_CREATED)
async def add_wish(body: WishCreate, user: VerifiedUser, db: DbSession) -> WishInfo:
    """Add a wish. If you're locked, your partner is notified."""
    return await service.add_wish(db, user, body)


@router.patch("/wishlist/{wish_id}")
async def update_wish(wish_id: uuid.UUID, body: WishUpdate, user: VerifiedUser, db: DbSession) -> WishInfo:
    return await service.update_wish(db, user, wish_id, body)


@router.delete("/wishlist/{wish_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_wish(wish_id: uuid.UUID, user: VerifiedUser, db: DbSession) -> None:
    await service.delete_wish(db, user, wish_id)


@router.put("/wishlist/{wish_id}/photo", openapi_extra=IMAGE_BODY)
async def set_wish_photo(wish_id: uuid.UUID, request: Request, user: VerifiedUser, db: DbSession) -> WishInfo:
    """A photo for the wish: the image file itself as the body, like PUT /me/photo (cleaned the same way)."""
    return await service.set_wish_photo(db, user, wish_id, await read_body(request))


@router.delete("/wishlist/{wish_id}/photo")
async def remove_wish_photo(wish_id: uuid.UUID, user: VerifiedUser, db: DbSession) -> WishInfo:
    return await service.remove_wish_photo(db, user, wish_id)


# --- Your partner's wishlist ----------------------------------------------------------------------


@router.get("/lock/partner-wishlist")
async def list_partner_wishes(user: VerifiedUser, db: DbSession) -> PartnerWishesResponse:
    return PartnerWishesResponse(wishes=await service.list_partner_wishes(db, user))


@router.put("/lock/partner-wishlist/{wish_id}/claim", status_code=status.HTTP_204_NO_CONTENT)
async def claim_wish(wish_id: uuid.UUID, user: VerifiedUser, db: DbSession) -> None:
    """"I'll get this 🎁". Only you see it; your partner is never told. Forgotten when the lock ends."""
    await service.claim_wish(db, user, wish_id)


@router.delete("/lock/partner-wishlist/{wish_id}/claim", status_code=status.HTTP_204_NO_CONTENT)
async def unclaim_wish(wish_id: uuid.UUID, user: VerifiedUser, db: DbSession) -> None:
    await service.unclaim_wish(db, user, wish_id)
