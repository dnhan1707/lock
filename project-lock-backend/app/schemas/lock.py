"""Ending a lock (alone or together) and the lock history."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

# EndedBy and HistoryEntry live in user.py (MeResponse uses them) and are re-exported here.
from app.schemas.user import EndedBy, HistoryEntry, UserSummary  # noqa: F401


class HistoryResponse(BaseModel):
    entries: list[HistoryEntry] = Field(description="Every lock, newest first. The active one, if any, is first.")


class NoticeDismissRequest(BaseModel):
    relationship_id: uuid.UUID = Field(description="The lock_ended_notice that was shown.")


# "expired" is never stored. It is reported for a pending request whose expires_at has passed.
BreakupStatus = Literal["pending", "expired", "agreed", "declined", "cancelled", "superseded"]

# Why the viewer cannot agree, in the order they are checked.
CannotAgreeReason = Literal["own_link", "not_for_you", "lock_ended", "expired", "closed"]


class BreakupRequestCreated(BaseModel):
    """Returned once, to the person asking. The token cannot be shown again: the server keeps only its hash."""

    id: uuid.UUID
    token: str
    link: str = Field(description="The link to send the partner, for example projectlock://breakup/<token>.")
    status: BreakupStatus
    expires_at: datetime
    created_at: datetime


class MyBreakupRequest(BaseModel):
    """A request on my current lock, made by me or by my partner (no token)."""

    id: uuid.UUID
    status: BreakupStatus
    created_by_me: bool
    expires_at: datetime
    created_at: datetime
    resolved_at: datetime | None


class CurrentBreakupRequestResponse(BaseModel):
    request: MyBreakupRequest | None = Field(
        description="The latest request on your current lock, or null (not locked, or nobody asked yet)."
    )


class BreakupViewResponse(BaseModel):
    """What someone who opened a breakup link sees."""

    status: BreakupStatus
    sender: UserSummary
    expires_at: datetime
    can_agree: bool
    reason: CannotAgreeReason | None = Field(description="Why can_agree is false. Null when it is true.")


class BreakupDeclinedResponse(BaseModel):
    status: Literal["declined"] = "declined"
