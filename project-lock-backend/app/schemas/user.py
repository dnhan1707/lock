import uuid
from datetime import datetime

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.together import MoodInfo


class UserSummary(BaseModel):
    """The public part of another user: what a partner or invite sender sees."""

    id: uuid.UUID
    first_name: str
    last_name: str


class PartnerInfo(UserSummary):
    """Your partner, while locked."""

    photo_url: str | None = Field(
        default=None,
        description="Their photo, shown on your profile while locked (Version 4). Null if they have none or "
        "don't share it: show their initials with a heart. Relative link; it expires after a few minutes.",
    )


class LockInfo(BaseModel):
    relationship_id: uuid.UUID
    locked_at: datetime
    partner: PartnerInfo
    my_mood: MoodInfo | None = Field(default=None, description='My "Right now" (Version 5). Null if none or faded.')
    partner_mood: MoodInfo | None = Field(
        default=None, description='My partner\'s "Right now" (Version 5). Null if none or older than 12 hours.'
    )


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
    photo_url: str | None = Field(
        default=None, description="My own photo (Version 4), null if none. Relative link; it expires after a few minutes."
    )
    share_photo: bool = Field(default=True, description="My photo shows on my partner's profile while we're locked.")
