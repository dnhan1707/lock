from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class PastLock(BaseModel):
    """A lock that ended. Only how long it lasted: no partner, no dates, no who ended it."""

    lasted_days: int = Field(description="Whole days from locking to the end (0 = less than a day).")


class PublicProfile(BaseModel):
    """What anyone with your phone number sees (versions/version3.md, "Looking someone up")."""

    first_name: str
    last_name: str
    status: Literal["single", "locked"]
    locked_since: datetime | None = Field(description="When the current lock started. Null when single.")
    past_locks: list[PastLock] = Field(description="Ended locks, newest first.")
    joined_at: datetime = Field(
        description='When the account was made. The app shows "Joined 12 days ago", or the month and year '
        "for accounts 60 days or older (versions/version4.md part 2)."
    )
    leaving: bool = Field(description='The account is scheduled for deletion: the app shows "Leaving Lock".')
    photo_url: str | None = Field(
        description="The face to show (Version 4). Single: their own photo. Locked: their partner's photo, if the "
        "partner shares it. Null: show initials when single, a heart when locked. Relative link; it expires."
    )
    photo_is_own: bool = Field(description="photo_url is this person's own face (false: their partner's, or none).")
    is_me: bool = Field(description="You looked up your own number: this is what others see.")


class LookupResponse(BaseModel):
    profile: PublicProfile | None = Field(description="Null when no account has this number.")
