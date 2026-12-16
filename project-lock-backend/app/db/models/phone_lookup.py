import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PhoneLookup(Base):
    """One "look someone up" by a user (Version 3). Only used to count searches per hour, so nobody can try
    every number. Stores who searched and when, never which number. Rows older than a day are deleted."""

    __tablename__ = "phone_lookups"
    __table_args__ = (Index("ix_phone_lookups_searcher_id_created_at", "searcher_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    searcher_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
