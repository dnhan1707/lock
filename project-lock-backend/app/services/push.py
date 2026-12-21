"""Push notifications (versions/version4.md, part 1).

How it works:
- Code that changes something calls one of the `notify_*` functions below, inside its transaction. That only
  queues the message on the session.
- When the transaction commits, the queued messages are sent in the background (after_commit below).
  If it rolls back, they are dropped. So a failed action never notifies anyone, and a slow or broken push
  service never slows down or breaks the action itself.
- Sending looks up the person's phones (push_tokens) and posts to Expo's push service, which passes the
  messages on to Apple and Google. Phones Expo says are gone are forgotten.

Tests replace `send` with a fake and call `drain()` to wait for background sending to finish.
"""

import asyncio
import logging
import math
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import httpx
from sqlalchemy import delete, event, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models.push_token import PushToken
from app.db.models.user import User
from app.db.session import SessionLocal

log = logging.getLogger(__name__)

_QUEUE_KEY = "push_queue"
_EXPO_BATCH = 100  # Expo accepts at most 100 messages per request


@dataclass(frozen=True)
class Push:
    user_id: uuid.UUID
    title: str
    body: str
    kind: str  # tells the app what happened; it never needs more than that


def _queue(db: AsyncSession, user_id: uuid.UUID, kind: str, title: str, body: str) -> None:
    db.info.setdefault(_QUEUE_KEY, []).append(Push(user_id=user_id, title=title, body=body, kind=kind))


# --- What gets sent (the table in versions/version4.md) ----------------------------------------


def notify_invite_accepted(db: AsyncSession, sender_id: uuid.UUID, by: str) -> None:
    _queue(db, sender_id, "invite_accepted", "You're locked in 🔒", f"{by} accepted your invite.")


def notify_invite_declined(db: AsyncSession, sender_id: uuid.UUID, by: str) -> None:
    _queue(db, sender_id, "invite_declined", "Invite declined", f"{by} didn't accept your invite.")


def notify_lock_ended(db: AsyncSession, partner_id: uuid.UUID, by: str) -> None:
    _queue(db, partner_id, "lock_ended", "Your lock has ended", f"{by} ended your lock.")


def notify_breakup_requested(db: AsyncSession, partner_id: uuid.UUID, by: str) -> None:
    _queue(db, partner_id, "breakup_requested", f"{by} wants to end your lock together", "Open Lock to answer.")


def notify_breakup_agreed(db: AsyncSession, sender_id: uuid.UUID, by: str) -> None:
    _queue(db, sender_id, "breakup_agreed", "Your lock has ended", f"{by} agreed to end your lock together.")


def notify_breakup_declined(db: AsyncSession, sender_id: uuid.UUID, by: str) -> None:
    _queue(db, sender_id, "breakup_declined", f"{by} wants to stay locked", "Your lock continues.")


# Version 5 "Together" (versions/version5.md).


def notify_mood(db: AsyncSession, partner_id: uuid.UUID, by: str, emoji: str, label: str, note: str | None) -> None:
    _queue(db, partner_id, "mood", f"{by}: {emoji} {label}", note or "Right now")


def notify_plan_added(db: AsyncSession, partner_id: uuid.UUID, by: str, title: str) -> None:
    _queue(db, partner_id, "plan_added", f"{by} added a plan 📝", title)


def notify_plan_done(db: AsyncSession, partner_id: uuid.UUID, by: str, title: str) -> None:
    _queue(db, partner_id, "plan_done", f"{by} ticked off a plan 🎉", title)


def notify_wish_added(db: AsyncSession, partner_id: uuid.UUID, by: str, title: str) -> None:
    _queue(db, partner_id, "wish_added", f"{by} added a wish 🎁", title)


def notify_deletion_soon(db: AsyncSession, user_id: uuid.UUID, delete_after: datetime, now: datetime) -> None:
    days = max(1, math.ceil((delete_after - now).total_seconds() / 86400))
    when = "tomorrow" if days == 1 else f"in {days} days"
    _queue(db, user_id, "deletion_soon", f"Your account will be deleted {when}", "Open Lock if you want to keep it.")


# --- Phones ------------------------------------------------------------------------------------


async def register_token(db: AsyncSession, user_id: uuid.UUID, token: str) -> None:
    """This phone now gets this account's notifications (moved here if another account had it)."""
    # Lock the user row first (app/services/locks.py), so a removal running at the same time finishes
    # before or after this, never in between. If the account is already gone, there is nothing to do.
    if await db.scalar(select(User.id).where(User.id == user_id).with_for_update()) is None:
        await db.rollback()
        return
    now = func.clock_timestamp()  # the real time, not the transaction start: keeps the "newest" order exact
    await db.execute(
        insert(PushToken)
        .values(user_id=user_id, token=token, updated_at=now)
        .on_conflict_do_update(index_elements=[PushToken.token], set_={"user_id": user_id, "updated_at": now})
    )
    # Keep only the newest phones.
    newest = (
        select(PushToken.id)
        .where(PushToken.user_id == user_id)
        .order_by(PushToken.updated_at.desc(), PushToken.id)
        .limit(settings.push_max_phones)
    )
    await db.execute(delete(PushToken).where(PushToken.user_id == user_id, PushToken.id.not_in(newest)))
    await db.commit()


async def forget_token(db: AsyncSession, user_id: uuid.UUID, token: str) -> None:
    """Logging out: this phone stops getting this account's notifications. Caller commits."""
    await db.execute(delete(PushToken).where(PushToken.user_id == user_id, PushToken.token == token))


async def forget_all_tokens(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Every phone stops getting this account's notifications. Caller commits."""
    await db.execute(delete(PushToken).where(PushToken.user_id == user_id))


# --- Sending -----------------------------------------------------------------------------------

Sender = Callable[[list[dict[str, Any]]], Awaitable[list[dict[str, Any]]]]


async def _send_to_expo(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """POST up to 100 messages to Expo. Returns one ticket per message, in the same order."""
    headers = {"Accept": "application/json"}
    if settings.expo_access_token:
        headers["Authorization"] = f"Bearer {settings.expo_access_token}"
    async with httpx.AsyncClient(timeout=settings.push_timeout_seconds) as client:
        resp = await client.post(settings.expo_push_url, json=messages, headers=headers)
        resp.raise_for_status()
        return resp.json()["data"]


send: Sender = _send_to_expo  # replaced in tests

_running: set[asyncio.Task[None]] = set()


async def _deliver(pushes: list[Push]) -> None:
    try:
        async with SessionLocal() as db:
            rows = (
                await db.execute(
                    select(PushToken.user_id, PushToken.token).where(
                        PushToken.user_id.in_({p.user_id for p in pushes})
                    )
                )
            ).all()
        phones: dict[uuid.UUID, list[str]] = {}
        for user_id, token in rows:
            phones.setdefault(user_id, []).append(token)
        messages = [
            {"to": token, "title": p.title, "body": p.body, "data": {"type": p.kind}, "sound": "default"}
            for p in pushes
            for token in phones.get(p.user_id, [])
        ]
        for start in range(0, len(messages), _EXPO_BATCH):
            batch = messages[start : start + _EXPO_BATCH]
            tickets = await send(batch)
            gone = [
                m["to"]
                for m, t in zip(batch, tickets, strict=False)
                if t.get("status") == "error" and (t.get("details") or {}).get("error") == "DeviceNotRegistered"
            ]
            if gone:
                async with SessionLocal() as db:
                    await db.execute(delete(PushToken).where(PushToken.token.in_(gone)))
                    await db.commit()
    except Exception:
        # Never fatal: the change is already saved, and the app shows it when opened.
        log.exception("Sending push notifications failed")


def _forget_finished() -> None:
    _running.difference_update([t for t in _running if t.done()])


def _start(pushes: list[Push]) -> None:
    _forget_finished()
    # Keep a reference until it finishes, or asyncio may drop the task half way.
    _running.add(asyncio.get_running_loop().create_task(_deliver(pushes)))


async def drain() -> None:
    """Wait until every notification started so far has been sent (or failed). For tests."""
    while pending := [t for t in _running if not t.done()]:
        await asyncio.gather(*pending, return_exceptions=True)
    _forget_finished()


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    pushes = session.info.pop(_QUEUE_KEY, None)
    if pushes and settings.push_enabled:
        _start(pushes)


@event.listens_for(Session, "after_rollback")
def _after_rollback(session: Session) -> None:
    session.info.pop(_QUEUE_KEY, None)
