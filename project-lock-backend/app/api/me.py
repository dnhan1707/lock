from fastapi import APIRouter, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.lock import HistoryResponse, NoticeDismissRequest
from app.schemas.user import DeletionInfo, MeResponse
from app.services import accounts as account_service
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


@router.post("/me/deletion")
async def schedule_deletion(user: CurrentUser, db: DbSession) -> DeletionInfo:
    """Delete my account after 30 days. Ends my lock now (my partner is told). Asking again keeps the date."""
    return await account_service.schedule_deletion(db, user)


@router.delete("/me/deletion", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_deletion(user: CurrentUser, db: DbSession) -> None:
    """Keep my account. Possible any time before the deletion date."""
    await account_service.cancel_deletion(db, user)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def remove_now(user: CurrentUser, db: DbSession) -> None:
    """Remove my account and all my data right away ("Remove now"; free in v2, paid later)."""
    await account_service.remove_now(db, user)
