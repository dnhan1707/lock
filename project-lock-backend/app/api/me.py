from fastapi import APIRouter, status

from app.api.deps import CurrentUser, DbSession, VerifiedUser
from app.schemas.auth import VerifyPhoneRequest
from app.schemas.lock import HistoryResponse, NoticeDismissRequest
from app.schemas.push import PushTokenRequest
from app.schemas.user import DeletionInfo, MeResponse
from app.services import accounts as account_service
from app.services import breakups as breakup_service
from app.services import push as push_service
from app.services import users as users_service
from app.services.verification import CodeSentResponse

router = APIRouter(tags=["me"])


@router.get("/me")
async def get_me(user: CurrentUser, db: DbSession) -> MeResponse:
    return await users_service.get_me(db, user)


@router.post("/me/phone-verification/code")
async def request_phone_verification(user: CurrentUser, db: DbSession) -> CodeSentResponse:
    """Send a code to verify my number (accounts made before Version 3). 409 if already verified."""
    return await users_service.request_phone_verification(db, user)


@router.post("/me/phone-verification", status_code=status.HTTP_204_NO_CONTENT)
async def verify_phone(body: VerifyPhoneRequest, user: CurrentUser, db: DbSession) -> None:
    """Enter the code. Afterwards every route works."""
    await users_service.verify_phone(db, user, body.code)


@router.put("/me/push-token", status_code=status.HTTP_204_NO_CONTENT)
async def register_push_token(body: PushTokenRequest, user: CurrentUser, db: DbSession) -> None:
    """This phone gets my notifications from now on. Send it every time the app starts: it's safe to repeat,
    and it moves the phone to my account if someone else used it before. Log out with `push_token` to stop."""
    await push_service.register_token(db, user.id, body.token)


@router.get("/me/history")
async def get_history(user: VerifiedUser, db: DbSession) -> HistoryResponse:
    """Every lock you have had, newest first, worded from your side via `ended_by`."""
    return HistoryResponse(entries=await breakup_service.history(db, user.id))


@router.post("/me/lock-ended-notice/dismiss", status_code=status.HTTP_204_NO_CONTENT)
async def dismiss_lock_ended_notice(body: NoticeDismissRequest, user: VerifiedUser, db: DbSession) -> None:
    """The app showed `lock_ended_notice`: do not show it again."""
    await breakup_service.dismiss_lock_ended_notice(db, user.id, body.relationship_id)


@router.post("/me/deletion")
async def schedule_deletion(user: VerifiedUser, db: DbSession) -> DeletionInfo:
    """Delete my account after 30 days. Ends my lock now (my partner is told). Asking again keeps the date."""
    return await account_service.schedule_deletion(db, user)


@router.delete("/me/deletion", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_deletion(user: VerifiedUser, db: DbSession) -> None:
    """Keep my account. Possible any time before the deletion date."""
    await account_service.cancel_deletion(db, user)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def remove_now(user: VerifiedUser, db: DbSession) -> None:
    """Remove my account and all my data right away ("Remove now"; free in v2, paid later)."""
    await account_service.remove_now(db, user)
