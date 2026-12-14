import uuid
from datetime import datetime

from typing import Literal

from pydantic import BaseModel, Field


class UserSummary(BaseModel):
    """The public part of another user: what a partner or invite sender sees."""

    id: uuid.UUID
    first_name: str
    last_name: str


PartnerInfo = UserSummary


class LockInfo(BaseModel):
    relationship_id: uuid.UUID
    locked_at: datetime
    partner: PartnerInfo


# Who ended a lock, from the viewer's side. The app words it ("You ended…", "Alice ended…", "You and Alice…").
EndedBy = Literal["me", "partner", "both"]


class HistoryEntry(BaseModel):
    """One lock, as one of its two people sees it."""

    relationship_id: uuid.UUID
    partner: UserSummary | None = Field(description="Null if the partner's account was deleted.")
    locked_at: datetime
    ended_at: datetime | None = Field(description="Null while the lock is active.")
    ended_by: EndedBy | None = Field(description="Null while the lock is active.")


class DeletionInfo(BaseModel):
    requested_at: datetime
    delete_after: datetime = Field(description="When the account and all its data are removed, unless cancelled.")


class MeResponse(BaseModel):
    id: uuid.UUID
    phone: str
    first_name: str
    last_name: str
    created_at: datetime
    phone_verified: bool = Field(
        description="False for accounts made before Version 3. Until verified, only GET /me, the "
        "/me/phone-verification routes and logging out work; everything else answers 403 PHONE_NOT_VERIFIED."
    )
    lock: LockInfo | None = None
    lock_ended_notice: HistoryEntry | None = Field(
        default=None,
        description='A lock that ended and that you have not been shown yet ("Alice ended your lock."). '
        "Show it once, then POST /me/lock-ended-notice/dismiss.",
    )
    deletion: DeletionInfo | None = Field(
        default=None, description="Set while the account is scheduled for deletion (DELETE /me/deletion cancels)."
    )
