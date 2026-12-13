from fastapi import APIRouter, status

from app.api.deps import DbSession
from app.schemas.auth import LoginRequest, LogoutRequest, RefreshRequest, SignupRequest, TokenResponse
from app.services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/signup", status_code=status.HTTP_201_CREATED)
async def signup(data: SignupRequest, db: DbSession) -> TokenResponse:
    return await auth_service.signup(db, data)


@router.post("/login")
async def login(data: LoginRequest, db: DbSession) -> TokenResponse:
    return await auth_service.login(db, data)


@router.post("/refresh")
async def refresh(data: RefreshRequest, db: DbSession) -> TokenResponse:
    return await auth_service.refresh(db, data.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(data: LogoutRequest, db: DbSession) -> None:
    await auth_service.logout(db, data.refresh_token)
