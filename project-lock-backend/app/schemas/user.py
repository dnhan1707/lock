import uuid
from datetime import datetime

from pydantic import BaseModel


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


class MeResponse(BaseModel):
    id: uuid.UUID
    phone: str
    first_name: str
    last_name: str
    created_at: datetime
    lock: LockInfo | None = None
