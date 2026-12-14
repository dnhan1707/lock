import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, LargeBinary, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PhoneCode(Base):
    """A code sent to a phone number, waiting to be entered (Version 3).

    One row per (phone, purpose): asking again replaces the row, so only the newest code works.
    The row is deleted when the code is used. Not linked to a user: a signup code exists before the user does.
    """

    __tablename__ = "phone_codes"
    __table_args__ = (
        UniqueConstraint("phone", "purpose"),
        CheckConstraint("purpose IN ('signup', 'verify', 'reset')", name="purpose_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    phone: Mapped[str]  # E.164
    purpose: Mapped[str]
    # SHA-256 of the code, like every other secret we store.
    code_hash: Mapped[bytes] = mapped_column(LargeBinary)
    attempts: Mapped[int] = mapped_column(server_default=text("0"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # When the code was (last) sent: used for the "wait before resending" rule.
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
