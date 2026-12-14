import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, LargeBinary, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class BreakupRequest(Base):
    """A "let's end it together" link. Works like an invite, but only the partner in that lock can agree.

    "Expired" is not stored: a request is expired when status = 'pending' and expires_at < now().
    """

    __tablename__ = "breakup_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'agreed', 'declined', 'cancelled', 'superseded')",
            name="status_valid",
        ),
        CheckConstraint("status = 'pending' OR resolved_at IS NOT NULL", name="resolved_at_when_closed"),
        # At most one open request per lock. A new one replaces the old.
        Index(
            "uq_breakup_requests_one_pending_per_relationship",
            "relationship_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    relationship_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("relationships.id"), index=True)
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    # SHA-256 of the random token in the link. The link itself is never stored.
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    status: Mapped[str] = mapped_column(server_default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
