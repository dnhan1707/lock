from typing import Annotated

from fastapi import APIRouter, Path, status

from app.api.deps import DbSession, VerifiedUser
from app.schemas.invite import (
    CurrentInviteResponse,
    InviteCreatedResponse,
    InviteDeclinedResponse,
    InviteViewResponse,
    MyInvite,
)
from app.schemas.user import LockInfo
from app.services import invites as invite_service

router = APIRouter(prefix="/invites", tags=["invites"])

Token = Annotated[str, Path(min_length=1, max_length=128, description="The token from the invite link.")]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_invite(user: VerifiedUser, db: DbSession) -> InviteCreatedResponse:
    """Create an invite link. Replaces your previous open invite. The token is shown only in this response."""
    return await invite_service.create_invite(db, user)


# The /current routes are declared before /{token}, so "current" is never read as a token.
@router.get("/current")
async def get_current_invite(user: VerifiedUser, db: DbSession) -> CurrentInviteResponse:
    """Your most recent invite and its status. The waiting screen polls this."""
    return await invite_service.get_current_invite(db, user)


@router.post("/current/cancel")
async def cancel_current_invite(user: VerifiedUser, db: DbSession) -> MyInvite:
    return await invite_service.cancel_current_invite(db, user)


@router.get("/{token}")
async def view_invite(token: Token, user: VerifiedUser, db: DbSession) -> InviteViewResponse:
    """What the person who opened the link sees, and whether they can accept."""
    return await invite_service.view_invite(db, user, token)


@router.post("/{token}/accept")
async def accept_invite(token: Token, user: VerifiedUser, db: DbSession) -> LockInfo:
    """Lock in with the sender. Safe to repeat: accepting again returns the same lock."""
    return await invite_service.accept_invite(db, user, token)


@router.post("/{token}/decline")
async def decline_invite(token: Token, user: VerifiedUser, db: DbSession) -> InviteDeclinedResponse:
    await invite_service.decline_invite(db, user, token)
    return InviteDeclinedResponse()
