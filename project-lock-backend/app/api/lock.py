"""Your current lock: end it alone, or ask your partner to end it together."""

from fastapi import APIRouter, status

from app.api.deps import DbSession, VerifiedUser
from app.schemas.lock import (
    BreakupRequestCreated,
    CurrentBreakupRequestResponse,
    HistoryEntry,
    MyBreakupRequest,
)
from app.services import breakups as breakup_service

router = APIRouter(prefix="/lock", tags=["lock"])


@router.post("/end")
async def end_lock(user: VerifiedUser, db: DbSession) -> HistoryEntry:
    """End your lock now. Your partner is not asked; they see "<you> ended your lock." next time."""
    return await breakup_service.end_lock_alone(db, user)


@router.post("/breakup-requests", status_code=status.HTTP_201_CREATED)
async def create_breakup_request(user: VerifiedUser, db: DbSession) -> BreakupRequestCreated:
    """Create an "end it together" link for your partner. Replaces any open one. The token is shown only here."""
    return await breakup_service.create_breakup_request(db, user)


@router.get("/breakup-requests/current")
async def get_current_breakup_request(user: VerifiedUser, db: DbSession) -> CurrentBreakupRequestResponse:
    """The latest request on your current lock, from you or your partner. The Locked screen polls this."""
    return await breakup_service.current_breakup_request(db, user)


@router.post("/breakup-requests/current/cancel")
async def cancel_breakup_request(user: VerifiedUser, db: DbSession) -> MyBreakupRequest:
    """Cancel your own open request."""
    return await breakup_service.cancel_breakup_request(db, user)
