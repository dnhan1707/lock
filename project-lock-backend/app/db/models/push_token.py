import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PushToken(Base):
    """A phone that gets push notifications for this account (Version 4). The token is the phone's Expo push
    address. A phone belongs to one account at a time: registering it again moves it to the new account."""

    __tablename__ = "push_tokens"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token: Mapped[str] = mapped_column(unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Last time the app sent it. Used to drop the oldest phone when an account has too many.
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
