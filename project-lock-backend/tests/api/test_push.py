"""Version 4 part 1: push notifications (versions/version4.md).

Every test has a fake Expo (the `expo` fixture in conftest.py) that records messages instead of sending them.
Each person registers a phone whose token is their name, so `_to(messages)` shows who was told.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.push_token import PushToken
from app.db.models.user import User
from app.services.accounts import remind_due_deletions
from tests.conftest import CODE, FakeExpo, NewUserFn, SignupFn, TestUser, bearer


def _token(name: str) -> str:
    return f"ExponentPushToken[{name}]"


async def _phone(client: httpx.AsyncClient, user: TestUser, name: str | None = None) -> str:
    """Register a phone for this user (token named after them by default)."""
    token = _token(name or user.first_name)
    resp = await client.put("/me/push-token", json={"token": token}, headers=user.headers)
    assert resp.status_code == 204, resp.text
    return token


def _to(messages: list[dict[str, Any]]) -> list[str]:
    return [m["to"] for m in messages]


async def _people(client: httpx.AsyncClient, new_user: NewUserFn, *names: str) -> list[TestUser]:
    users = [await new_user(n) for n in names]
    for u in users:
        await _phone(client, u)
    return users


async def _invite(client: httpx.AsyncClient, user: TestUser) -> str:
    return (await client.post("/invites", headers=user.headers)).json()["token"]


async def _lock(client: httpx.AsyncClient, a: TestUser, b: TestUser) -> None:
    resp = await client.post(f"/invites/{await _invite(client, a)}/accept", headers=b.headers)
    assert resp.status_code == 200, resp.text


async def _tokens_of(db: AsyncSession, user: TestUser) -> list[str]:
    return sorted((await db.scalars(select(PushToken.token).where(PushToken.user_id == user.id))).all())


# --- Registering a phone ----------------------------------------------------------------------


async def test_register_a_phone(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    await _phone(client, alice)
    await _phone(client, alice)  # the app sends it at every start: repeating is fine
    assert await _tokens_of(db, alice) == [_token("Alice")]


@pytest.mark.parametrize(
    "token", ["", "hello", "ExponentPushToken[]", "ExponentPushToken[a b]", "ExponentPushToken[" + "x" * 300 + "]"]
)
async def test_register_refuses_something_that_is_not_a_push_token(
    client: httpx.AsyncClient, new_user: NewUserFn, token: str
) -> None:
    alice = await new_user("Alice")
    resp = await client.put("/me/push-token", json={"token": token}, headers=alice.headers)
    assert resp.status_code == 422


async def test_both_token_spellings_are_accepted(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    resp = await client.put("/me/push-token", json={"token": "ExpoPushToken[abc-123_X]"}, headers=alice.headers)
    assert resp.status_code == 204


async def test_register_needs_login(client: httpx.AsyncClient) -> None:
    resp = await client.put("/me/push-token", json={"token": _token("x")})
    assert resp.status_code == 401


async def test_a_phone_moves_to_whoever_logs_in_on_it(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob, carol, dave = [await new_user(n) for n in ("Alice", "Bob", "Carol", "Dave")]
    await _phone(client, alice, "shared")
    await _phone(client, bob, "shared")  # Bob logged in on Alice's phone
    assert await _tokens_of(db, alice) == []
    assert await _tokens_of(db, bob) == [_token("shared")]

    await _lock(client, alice, carol)  # Alice is told: she has no phone any more
    await _lock(client, bob, dave)  # Bob is told, on the shared phone
    [msg] = await expo.sent()
    assert (msg["to"], msg["body"]) == (_token("shared"), "Dave accepted your invite.")


async def test_only_the_newest_phones_are_kept(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "push_max_phones", 2)
    alice = await new_user("Alice")
    for name in ["one", "two", "three"]:
        await _phone(client, alice, name)
    assert await _tokens_of(db, alice) == [_token("three"), _token("two")]
    await _phone(client, alice, "two")  # used again: now the newest, so "three" is next to go
    await _phone(client, alice, "four")
    assert await _tokens_of(db, alice) == [_token("four"), _token("two")]


# --- Who is told what -------------------------------------------------------------------------


async def test_invite_accepted_tells_only_the_sender(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _lock(client, alice, bob)
    assert await expo.sent() == [
        {
            "to": _token("Alice"),
            "title": "You're locked in 🔒",
            "body": "Bob accepted your invite.",
            "data": {"type": "invite_accepted"},
            "sound": "default",
        }
    ]


async def test_invite_declined_tells_the_sender(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    resp = await client.post(f"/invites/{await _invite(client, alice)}/decline", headers=bob.headers)
    assert resp.status_code == 200
    [msg] = await expo.sent()
    assert (msg["to"], msg["title"], msg["body"], msg["data"]) == (
        _token("Alice"),
        "Invite declined",
        "Bob didn't accept your invite.",
        {"type": "invite_declined"},
    )


async def test_ending_alone_tells_the_partner(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _lock(client, alice, bob)
    await expo.clear()
    assert (await client.post("/lock/end", headers=alice.headers)).status_code == 200
    [msg] = await expo.sent()
    assert (msg["to"], msg["title"], msg["body"], msg["data"]) == (
        _token("Bob"),
        "Your lock has ended",
        "Alice ended your lock.",
        {"type": "lock_ended"},
    )


async def test_asking_to_end_together_tells_the_partner(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _lock(client, alice, bob)
    await expo.clear()
    assert (await client.post("/lock/breakup-requests", headers=alice.headers)).status_code == 201
    [msg] = await expo.sent()
    assert (msg["to"], msg["title"], msg["body"], msg["data"]) == (
        _token("Bob"),
        "Alice wants to end your lock together",
        "Open Lock to answer.",
        {"type": "breakup_requested"},
    )


async def test_agreeing_tells_the_one_who_asked(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _lock(client, alice, bob)
    token = (await client.post("/lock/breakup-requests", headers=alice.headers)).json()["token"]
    await expo.clear()
    assert (await client.post(f"/breakups/{token}/agree", headers=bob.headers)).status_code == 200
    [msg] = await expo.sent()
    assert (msg["to"], msg["title"], msg["body"], msg["data"]) == (
        _token("Alice"),
        "Your lock has ended",
        "Bob agreed to end your lock together.",
        {"type": "breakup_agreed"},
    )


async def test_saying_no_tells_the_one_who_asked(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _lock(client, alice, bob)
    token = (await client.post("/lock/breakup-requests", headers=alice.headers)).json()["token"]
    await expo.clear()
    assert (await client.post(f"/breakups/{token}/decline", headers=bob.headers)).status_code == 200
    [msg] = await expo.sent()
    assert (msg["to"], msg["title"], msg["body"], msg["data"]) == (
        _token("Alice"),
        "Bob wants to stay locked",
        "Your lock continues.",
        {"type": "breakup_declined"},
    )


@pytest.mark.parametrize("how", ["schedule", "remove_now"])
async def test_deleting_an_account_while_locked_tells_the_partner(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn, how: str
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _lock(client, alice, bob)
    await expo.clear()
    if how == "schedule":
        assert (await client.post("/me/deletion", headers=alice.headers)).status_code == 200
    else:
        assert (await client.delete("/me", headers=alice.headers)).status_code == 204
    [msg] = await expo.sent()
    assert (msg["to"], msg["body"], msg["data"]) == (_token("Bob"), "Alice ended your lock.", {"type": "lock_ended"})


async def test_deleting_an_account_while_single_tells_nobody(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn
) -> None:
    [alice, _] = await _people(client, new_user, "Alice", "Bob")
    assert (await client.post("/me/deletion", headers=alice.headers)).status_code == 200
    assert await expo.sent() == []


async def test_every_phone_of_the_account_is_told(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _phone(client, alice, "alice-phone")
    await _phone(client, alice, "alice-tablet")
    await _lock(client, alice, bob)
    assert sorted(_to(await expo.sent())) == [_token("alice-phone"), _token("alice-tablet")]


async def test_someone_without_a_phone_is_simply_not_told(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _phone(client, bob)
    await _lock(client, alice, bob)
    assert await expo.sent() == []


# --- Nothing for failures and repeats ---------------------------------------------------------


async def test_accepting_again_sends_nothing_more(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    token = await _invite(client, alice)
    await client.post(f"/invites/{token}/accept", headers=bob.headers)
    again = await client.post(f"/invites/{token}/accept", headers=bob.headers)
    assert again.status_code == 200
    assert len(await expo.sent()) == 1


async def test_declining_again_sends_nothing_more(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    token = await _invite(client, alice)
    await client.post(f"/invites/{token}/decline", headers=bob.headers)
    await client.post(f"/invites/{token}/decline", headers=bob.headers)
    assert len(await expo.sent()) == 1


async def test_agreeing_or_saying_no_again_sends_nothing_more(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _lock(client, alice, bob)
    no = (await client.post("/lock/breakup-requests", headers=alice.headers)).json()["token"]
    await client.post(f"/breakups/{no}/decline", headers=bob.headers)
    await client.post(f"/breakups/{no}/decline", headers=bob.headers)
    yes = (await client.post("/lock/breakup-requests", headers=alice.headers)).json()["token"]
    await client.post(f"/breakups/{yes}/agree", headers=bob.headers)
    await client.post(f"/breakups/{yes}/agree", headers=bob.headers)
    kinds = [m["data"]["type"] for m in await expo.sent()]
    assert kinds == ["invite_accepted", "breakup_requested", "breakup_declined", "breakup_requested", "breakup_agreed"]


async def test_a_failed_accept_sends_nothing(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    token = await _invite(client, alice)
    await client.post("/me/deletion", headers=bob.headers)  # Bob can't lock in while deletion is pending
    resp = await client.post(f"/invites/{token}/accept", headers=bob.headers)
    assert resp.status_code == 409
    assert await expo.sent() == []


async def test_a_rolled_back_change_sends_nothing(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    """Anything queued in a transaction that rolls back is dropped, even if the same session commits later."""
    from app.services import push

    alice = await new_user("Alice")
    await _phone(client, alice)
    alice_id = (await db.scalars(select(User.id).where(User.first_name == "Alice"))).one()
    push.notify_lock_ended(db, alice_id, by="Nobody")
    await db.rollback()
    await db.execute(update(User).where(User.id == alice_id).values(last_name="B"))
    await db.commit()
    assert await expo.sent() == []


# --- Phones that stop getting notifications ---------------------------------------------------


async def test_logging_out_stops_notifications_to_that_phone(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    await _phone(client, alice, "alice-tablet")
    resp = await client.post(
        "/auth/logout", json={"refresh_token": alice.tokens["refresh_token"], "push_token": _token("Alice")}
    )
    assert resp.status_code == 204
    assert await _tokens_of(db, alice) == [_token("alice-tablet")]  # her other phone still gets them
    await _lock(client, alice, bob)
    assert _to(await expo.sent()) == [_token("alice-tablet")]


async def test_logging_out_twice_still_forgets_the_phone(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    [alice] = await _people(client, new_user, "Alice")
    await client.post("/auth/logout", json={"refresh_token": alice.tokens["refresh_token"]})
    resp = await client.post(
        "/auth/logout", json={"refresh_token": alice.tokens["refresh_token"], "push_token": _token("Alice")}
    )
    assert resp.status_code == 204
    assert await _tokens_of(db, alice) == []


async def test_logging_out_cannot_drop_someone_elses_phone(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    resp = await client.post(
        "/auth/logout", json={"refresh_token": alice.tokens["refresh_token"], "push_token": _token("Bob")}
    )
    assert resp.status_code == 204
    assert await _tokens_of(db, bob) == [_token("Bob")]
    resp = await client.post("/auth/logout", json={"refresh_token": "not-a-session", "push_token": _token("Bob")})
    assert resp.status_code == 204
    assert await _tokens_of(db, bob) == [_token("Bob")]


async def test_password_reset_stops_notifications_to_every_phone(
    client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn, new_user: NewUserFn
) -> None:
    phone = "+1 415 555 0999"
    tokens = await signup(phone=phone, first_name="Alice")
    alice_id = (await client.get("/me", headers=bearer(tokens["access_token"]))).json()["id"]
    for name in ["one", "two"]:
        await client.put("/me/push-token", json={"token": _token(name)}, headers=bearer(tokens["access_token"]))
    await client.post("/auth/password-reset/code", json={"phone": phone})
    resp = await client.post(
        "/auth/password-reset", json={"phone": phone, "code": CODE, "new_password": "a brand new password"}
    )
    assert resp.status_code == 200, resp.text
    left = await db.scalar(select(func.count()).select_from(PushToken).where(PushToken.user_id == alice_id))
    assert left == 0


async def test_a_removed_account_forgets_its_phones(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    [alice] = await _people(client, new_user, "Alice")
    assert (await client.delete("/me", headers=alice.headers)).status_code == 204
    assert await db.scalar(select(func.count()).select_from(PushToken)) == 0


async def test_a_phone_expo_says_is_gone_is_forgotten(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _phone(client, alice, "uninstalled")
    await _phone(client, alice, "still-here")
    expo.gone.add(_token("uninstalled"))
    await _lock(client, alice, bob)
    await expo.sent()
    assert await _tokens_of(db, alice) == [_token("still-here")]


async def test_a_broken_push_service_does_not_break_the_action(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn, caplog: pytest.LogCaptureFixture
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    expo.broken = True
    await _lock(client, alice, bob)  # asserts 200
    assert await expo.sent() == []
    assert "Sending push notifications failed" in caplog.text  # logged, not raised
    me = (await client.get("/me", headers=alice.headers)).json()
    assert me["lock"]["partner"]["first_name"] == "Bob"


async def test_push_can_be_switched_off(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = await _people(client, new_user, "Alice", "Bob")
    monkeypatch.setattr(settings, "push_enabled", False)
    await _lock(client, alice, bob)
    assert await expo.sent() == []


# --- "Your account will be deleted in 3 days" ------------------------------------------------


async def _deletion_in(db: AsyncSession, user: TestUser, delta: timedelta) -> None:
    now = datetime.now(UTC)
    await db.execute(
        update(User).where(User.id == user.id).values(deletion_requested_at=now, delete_after=now + delta)
    )
    await db.commit()


async def test_the_reminder_is_sent_once_close_to_the_date(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    soon, later, single = await _people(client, new_user, "Soon", "Later", "Single")
    await _deletion_in(db, soon, timedelta(days=2, hours=20))
    await _deletion_in(db, later, timedelta(days=3, hours=1))

    assert await remind_due_deletions(db) == 1
    assert await remind_due_deletions(db) == 0  # only once
    [msg] = await expo.sent()
    assert (msg["to"], msg["title"], msg["body"], msg["data"]) == (
        _token("Soon"),
        "Your account will be deleted in 3 days",
        "Open Lock if you want to keep it.",
        {"type": "deletion_soon"},
    )


async def test_the_reminder_says_tomorrow_on_the_last_day(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    [alice] = await _people(client, new_user, "Alice")
    await _deletion_in(db, alice, timedelta(hours=5))
    assert await remind_due_deletions(db) == 1
    [msg] = await expo.sent()
    assert msg["title"] == "Your account will be deleted tomorrow"


async def test_no_reminder_once_the_date_has_passed(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    [alice] = await _people(client, new_user, "Alice")
    await _deletion_in(db, alice, timedelta(seconds=-1))
    assert await remind_due_deletions(db) == 0
    assert await expo.sent() == []


async def test_cancelling_and_asking_again_sends_a_new_reminder(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    [alice] = await _people(client, new_user, "Alice")
    await _deletion_in(db, alice, timedelta(days=1))
    assert await remind_due_deletions(db) == 1
    assert (await client.delete("/me/deletion", headers=alice.headers)).status_code == 204
    await _deletion_in(db, alice, timedelta(days=1))
    assert await remind_due_deletions(db) == 1
    assert len(await expo.sent()) == 2
