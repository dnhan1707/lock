import uuid
from datetime import datetime

from pydantic import BaseModel


class PartnerInfo(BaseModel):
    id: uuid.UUID
    first_name: str
    last_name: str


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
