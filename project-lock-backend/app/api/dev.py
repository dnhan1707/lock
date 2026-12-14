"""Development-only helpers. Every route here answers 404 when APP_ENV=production."""

from fastapi import APIRouter, Depends, status

from app.api.deps import DbSession, VerifiedUser
from app.core.config import settings
from app.core.errors import AppError
from app.services import breakups as breakup_service


def _refuse_in_production() -> None:
    # Checked on every request (not at startup), so it also holds if settings change at runtime.
    if settings.app_env == "production":
        raise AppError(404, "NOT_FOUND", "Not Found")


router = APIRouter(prefix="/dev", tags=["dev"], dependencies=[Depends(_refuse_in_production)])


@router.post("/unlock", status_code=status.HTTP_204_NO_CONTENT)
async def unlock(user: VerifiedUser, db: DbSession) -> None:
    """End your current lock (same as POST /lock/end). Kept for scripts and tests from v1."""
    await breakup_service.end_lock_alone(db, user)
