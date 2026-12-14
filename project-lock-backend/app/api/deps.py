"""Shared route dependencies. Use them as type hints: `async def route(db: DbSession, user: VerifiedUser)`."""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.models.user import User
from app.db.session import get_db

DbSession = Annotated[AsyncSession, Depends(get_db)]

# auto_error=False so a missing header gets our error format instead of FastAPI's default.
_bearer = HTTPBearer(auto_error=False)


def _unauthorized(code: str, message: str) -> AppError:
    return AppError(401, code, message, headers={"WWW-Authenticate": "Bearer"})


async def get_current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    """Read `Authorization: Bearer <access token>` and load the user. Raises 401 otherwise."""
    if credentials is None:
        raise _unauthorized("NOT_AUTHENTICATED", "Log in to continue.")
    user_id = decode_access_token(credentials.credentials)
    if user_id is None:
        raise _unauthorized("INVALID_TOKEN", "Access token is invalid or expired.")
    user = await db.get(User, user_id)
    if user is None:
        raise _unauthorized("INVALID_TOKEN", "Access token is invalid or expired.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def get_verified_user(user: CurrentUser) -> User:
    """Like CurrentUser, but the phone number must be verified (Version 3)."""
    if user.phone_verified_at is None:
        raise AppError(403, "PHONE_NOT_VERIFIED", "Verify your phone number to keep using Project Lock.")
    return user


# Use this for every route except GET /me and the phone-verification routes.
VerifiedUser = Annotated[User, Depends(get_verified_user)]
