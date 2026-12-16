import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "(deletion_requested_at IS NULL) = (delete_after IS NULL)", name="deletion_fields_together"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    phone: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    first_name: Mapped[str]
    last_name: Mapped[str]
    phone_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Account deletion (Version 2). Both null = not scheduled. The account and its data are removed
    # at delete_after, unless the user cancels first.
    deletion_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delete_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    # When the "deleted in 3 days" notification was sent (Version 4). Cleared when the deletion is cancelled.
    deletion_reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Profile photo (Version 4). The file's name in the photo store; null = no photo (initials are shown).
    photo_key: Mapped[str | None] = mapped_column(unique=True)
    # "Show my photo on my partner's profile". While locked, the partner's profile shows this user's face.
    share_photo: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
