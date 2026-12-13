from fastapi import APIRouter, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.lock import HistoryResponse, NoticeDismissRequest
from app.schemas.user import MeResponse
from app.services import breakups as breakup_service
from app.services import users as users_service

router = APIRouter(tags=["me"])


@router.get("/me")
async def get_me(user: CurrentUser, db: DbSession) -> MeResponse:
    return await users_service.get_me(db, user)


@router.get("/me/history")
async def get_history(user: CurrentUser, db: DbSession) -> HistoryResponse:
    """Every lock you have had, newest first, worded from your side via `ended_by`."""
    return HistoryResponse(entries=await breakup_service.history(db, user.id))


@router.post("/me/lock-ended-notice/dismiss", status_code=status.HTTP_204_NO_CONTENT)
async def dismiss_lock_ended_notice(body: NoticeDismissRequest, user: CurrentUser, db: DbSession) -> None:
    """The app showed `lock_ended_notice`: do not show it again."""
    await breakup_service.dismiss_lock_ended_notice(db, user.id, body.relationship_id)
