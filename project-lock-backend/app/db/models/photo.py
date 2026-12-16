import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PhotoUpload(Base):
    """One photo upload (Version 4). Only used to count uploads per hour. Rows older than a day are deleted."""

    __tablename__ = "photo_uploads"
    __table_args__ = (Index("ix_photo_uploads_user_id_created_at", "user_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # "profile" or "wish" (Version 5): each has its own hourly limit.
    kind: Mapped[str] = mapped_column(server_default="profile")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PhotoReport(Base):
    """Someone reported a profile photo (Version 4). Saved for review; the photo stays up. Reporting the same
    photo twice counts once. Removed with either account."""

    __tablename__ = "photo_reports"
    __table_args__ = (UniqueConstraint("reporter_id", "photo_key", name="uq_photo_reports_reporter_photo"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    reporter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    photo_key: Mapped[str]
    reason: Mapped[str]  # nudity, not_a_person, offensive, other
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
