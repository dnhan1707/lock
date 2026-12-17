"""Version 5 "Together" (versions/version5.md): plans on "Our list" and wishlist items.
"Right now" statuses live on relationship_members (one per person per lock)."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Plan(Base):
    """Something a couple wants to do together. Belongs to the lock: gone from view when it ends."""

    __tablename__ = "plans"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    relationship_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("relationships.id", ondelete="CASCADE"), index=True)
    title: Mapped[str]
    kind: Mapped[str]
    added_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    done_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Wish(Base):
    """One item on a person's gift wishlist. Belongs to the person, not the lock."""

    __tablename__ = "wishes"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str]
    link: Mapped[str | None]
    price: Mapped[str | None]
    note: Mapped[str | None]
    starred: Mapped[bool] = mapped_column(server_default=text("false"))
    photo_key: Mapped[str | None] = mapped_column(unique=True)
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # "I'll get this": the partner's secret claim, valid only while that lock is the active one.
    # The owner is never told. Forgotten when the lock row goes; ignored once the lock has ended.
    claimed_in: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("relationships.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
