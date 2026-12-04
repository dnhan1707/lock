from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.schemas.user import MeResponse
from app.services import users as users_service

router = APIRouter(tags=["me"])


@router.get("/me")
async def get_me(user: CurrentUser, db: DbSession) -> MeResponse:
    return await users_service.get_me(db, user)
