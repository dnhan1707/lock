from fastapi import APIRouter, status

from app.api.deps import DbSession
from app.schemas.auth import (
    LoginRequest,
    LogoutRequest,
    PasswordResetRequest,
    PhoneRequest,
    RefreshRequest,
    SignupRequest,
    TokenResponse,
)
from app.services import auth as auth_service
from app.services.verification import CodeSentResponse

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/signup/code")
async def signup_code(data: PhoneRequest, db: DbSession) -> CodeSentResponse:
    """Signup step 1: send a code to the number. 409 PHONE_TAKEN if it already has an account."""
    return await auth_service.signup_code(db, data)


@router.post("/signup", status_code=status.HTTP_201_CREATED)
async def signup(data: SignupRequest, db: DbSession) -> TokenResponse:
    """Signup step 2: the form plus the code. The account is created with a verified number."""
    return await auth_service.signup(db, data)


@router.post("/login")
async def login(data: LoginRequest, db: DbSession) -> TokenResponse:
    return await auth_service.login(db, data)


@router.post("/refresh")
async def refresh(data: RefreshRequest, db: DbSession) -> TokenResponse:
    return await auth_service.refresh(db, data.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(data: LogoutRequest, db: DbSession) -> None:
    await auth_service.logout(db, data.refresh_token, data.push_token)


@router.post("/password-reset/code")
async def password_reset_code(data: PhoneRequest, db: DbSession) -> CodeSentResponse:
    """Forgot password, step 1. Same answer whether or not the number has an account."""
    return await auth_service.password_reset_code(db, data)


@router.post("/password-reset")
async def password_reset(data: PasswordResetRequest, db: DbSession) -> TokenResponse:
    """Forgot password, step 2: new password, every other session logged out, logged in here."""
    return await auth_service.password_reset(db, data)
