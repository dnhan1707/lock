import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.user import UserSummary

# "expired" is never stored. It is reported for a pending invite whose expires_at has passed.
InviteStatus = Literal["pending", "expired", "accepted", "declined", "cancelled", "superseded"]

# Why the viewer cannot accept, in the order they are checked.
CannotAcceptReason = Literal[
    "own_invite", "you_are_locked", "deletion_pending", "closed", "expired", "sender_is_locked"
]


class InviteCreatedResponse(BaseModel):
    """Returned once, to the sender. The token cannot be shown again: the server keeps only its hash."""

    id: uuid.UUID
    token: str
    link: str = Field(description="The link to share, for example projectlock://invite/<token>.")
    status: InviteStatus
    expires_at: datetime
    created_at: datetime


class MyInvite(BaseModel):
    """The sender's view of their own invite (no token)."""

    id: uuid.UUID
    status: InviteStatus
    expires_at: datetime
    created_at: datetime
    resolved_at: datetime | None
    responder: UserSummary | None = Field(description="Who accepted or declined it.")


class CurrentInviteResponse(BaseModel):
    invite: MyInvite | None = Field(description="Your most recent invite, or null if you never sent one.")


class InviteViewResponse(BaseModel):
    """What someone who opened the link sees."""

    status: InviteStatus
    sender: UserSummary
    expires_at: datetime
    can_accept: bool
    reason: CannotAcceptReason | None = Field(description="Why can_accept is false. Null when it is true.")


class InviteDeclinedResponse(BaseModel):
    status: Literal["declined"] = "declined"
