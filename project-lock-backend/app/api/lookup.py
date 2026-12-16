from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import DbSession, VerifiedUser
from app.schemas.auth import Phone, Region
from app.schemas.lookup import LookupResponse
from app.services import lookup as lookup_service

router = APIRouter(prefix="/users", tags=["lookup"])


@router.get("/lookup")
async def lookup(
    phone: Annotated[Phone, Query(description="The full number, in any common format.")],
    user: VerifiedUser,
    db: DbSession,
    region: Annotated[Region | None, Query()] = None,
) -> LookupResponse:
    """Look someone up by their phone number: status, and how long their past locks lasted.
    Limited per user per hour (429 TOO_MANY_LOOKUPS)."""
    return await lookup_service.lookup(db, user, phone, region)
