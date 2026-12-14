"""The partner's side of an "end it together" link (projectlock://breakup/<token>)."""

from typing import Annotated

from fastapi import APIRouter, Path

from app.api.deps import DbSession, VerifiedUser
from app.schemas.lock import BreakupDeclinedResponse, BreakupViewResponse, HistoryEntry
from app.services import breakups as breakup_service

router = APIRouter(prefix="/breakups", tags=["lock"])

Token = Annotated[str, Path(min_length=1, max_length=128, description="The token from the breakup link.")]


@router.get("/{token}")
async def view_breakup(token: Token, user: VerifiedUser, db: DbSession) -> BreakupViewResponse:
    """What the person who opened the link sees, and whether they can agree."""
    return await breakup_service.view_breakup(db, user, token)


@router.post("/{token}/agree")
async def agree_breakup(token: Token, user: VerifiedUser, db: DbSession) -> HistoryEntry:
    """End the lock together. Safe to repeat: agreeing again returns the same result."""
    return await breakup_service.agree_breakup(db, user, token)


@router.post("/{token}/decline")
async def decline_breakup(token: Token, user: VerifiedUser, db: DbSession) -> BreakupDeclinedResponse:
    """Say no. The lock continues; the person who asked sees that you didn't agree."""
    await breakup_service.decline_breakup(db, user, token)
    return BreakupDeclinedResponse()
