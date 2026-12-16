"""Version 2: deleting your account (versions/version2.md, "Deleting your account")."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.invite import Invite
from app.db.models.refresh_token import RefreshToken
from app.db.models.relationship import Relationship
from app.db.models.user import User
from app.services.accounts import purge_due_accounts
from tests.conftest import CODE, PASSWORD, NewUserFn, TestUser, remove_account


async def _lock(client: httpx.AsyncClient, a: TestUser, b: TestUser) -> str:
    token = (await client.post("/invites", headers=a.headers)).json()["token"]
    resp = await client.post(f"/invites/{token}/accept", headers=b.headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["relationship_id"]


async def _me(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any]:
    return (await client.get("/me", headers=user.headers)).json()


async def _history(client: httpx.AsyncClient, user: TestUser) -> list[dict[str, Any]]:
    return (await client.get("/me/history", headers=user.headers)).json()["entries"]


async def _schedule(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any]:
    resp = await client.post("/me/deletion", headers=user.headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _make_due(db: AsyncSession) -> None:
    await db.execute(
        update(User).where(User.delete_after.is_not(None)).values(delete_after=datetime.now(UTC) - timedelta(seconds=1))
    )
    await db.commit()


def _parse(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


# --- Scheduling and cancelling -------------------------------------------------------------------


async def test_schedule_in_30_days_and_keep_using_the_account(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    info = await _schedule(client, alice)
    days = (_parse(info["delete_after"]) - _parse(info["requested_at"])).days
    assert days == 30

    me = await _me(client, alice)
    assert me["deletion"] == info  # the app shows the banner from this
    # Still possible: logging in, and reading the profile and history.
    phone = me["phone"]
    assert (await client.post("/auth/login", json={"phone": phone, "password": PASSWORD})).status_code == 200
    assert (await client.get("/me/history", headers=alice.headers)).status_code == 200


async def test_scheduling_twice_keeps_the_date(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user()
    first = await _schedule(client, alice)
    assert await _schedule(client, alice) == first


async def test_cancel(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _schedule(client, alice)
    assert (await client.delete("/me/deletion", headers=alice.headers)).status_code == 204
    assert (await _me(client, alice))["deletion"] is None
    await _lock(client, alice, bob)  # back to normal: can lock again


async def test_cancel_when_nothing_is_scheduled(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    resp = await client.delete("/me/deletion", headers=(await new_user()).headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "NO_DELETION_PENDING"


async def test_scheduling_while_locked_ends_the_lock_as_my_breakup(
    client: httpx.AsyncClient, new_user: NewUserFn
) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _lock(client, alice, bob)
    await _schedule(client, alice)

    assert (await _me(client, alice))["lock"] is None
    bob_me = await _me(client, bob)
    assert bob_me["lock"] is None
    assert bob_me["lock_ended_notice"]["ended_by"] == "partner"
    assert bob_me["lock_ended_notice"]["partner"]["first_name"] == "Alice"  # still there for 30 days
    # Cancelling the deletion does not bring the lock back.
    await client.delete("/me/deletion", headers=alice.headers)
    assert (await _me(client, alice))["lock"] is None


async def test_scheduling_cancels_my_open_invite(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    token = (await client.post("/invites", headers=alice.headers)).json()["token"]
    await _schedule(client, alice)
    view = (await client.get(f"/invites/{token}", headers=bob.headers)).json()
    assert view["status"] == "cancelled"
    assert view["can_accept"] is False


async def test_no_invites_while_deletion_is_pending(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    token = (await client.post("/invites", headers=bob.headers)).json()["token"]
    await _schedule(client, alice)

    resp = await client.post("/invites", headers=alice.headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "DELETION_PENDING"

    view = (await client.get(f"/invites/{token}", headers=alice.headers)).json()
    assert view["can_accept"] is False
    assert view["reason"] == "deletion_pending"
    resp = await client.post(f"/invites/{token}/accept", headers=alice.headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "DELETION_PENDING"
    assert (await _me(client, bob))["lock"] is None


async def test_deletion_needs_login(client: httpx.AsyncClient) -> None:
    assert (await client.post("/me/deletion")).status_code == 401


async def test_there_is_no_remove_now(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    """Version 4: deleting always waits 30 days. The old "remove right away" request is refused, so an old
    app never thinks the account is gone, and the account stays exactly as it was."""
    alice = await new_user("Alice")
    resp = await client.delete("/me", headers=alice.headers)
    assert resp.status_code == 405
    assert await db.scalar(select(func.count()).select_from(User)) == 1
    me = await _me(client, alice)
    assert me["deletion"] is None


# --- Removal (day 30) ------------------------------------------------------------------------------


async def test_removal_deletes_everything_and_frees_the_phone(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user("Alice")
    phone = (await _me(client, alice))["phone"]
    await client.post("/invites", headers=alice.headers)

    await remove_account(client, alice)

    assert await db.scalar(select(func.count()).select_from(User)) == 0
    assert await db.scalar(select(func.count()).select_from(RefreshToken)) == 0
    assert await db.scalar(select(func.count()).select_from(Invite)) == 0
    # Logged out everywhere: the access token and the refresh token no longer work.
    assert (await client.get("/me", headers=alice.headers)).status_code == 401
    refresh = await client.post("/auth/refresh", json={"refresh_token": alice.tokens["refresh_token"]})
    assert refresh.status_code == 401
    login = await client.post("/auth/login", json={"phone": phone, "password": PASSWORD})
    assert login.json()["code"] == "INVALID_CREDENTIALS"

    # The same phone can sign up again, as a brand-new account with no history.
    assert (await client.post("/auth/signup/code", json={"phone": phone})).status_code == 200
    resp = await client.post(
        "/auth/signup",
        json={"phone": phone, "password": PASSWORD, "first_name": "Alice", "last_name": "A", "code": CODE},
    )
    assert resp.status_code == 201
    again = await client.get("/me/history", headers={"Authorization": f"Bearer {resp.json()['access_token']}"})
    assert again.json()["entries"] == []


async def test_removal_after_deleting_while_locked(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    rel = await _lock(client, alice, bob)
    await remove_account(client, alice)

    bob_me = await _me(client, bob)
    assert bob_me["lock"] is None
    notice = bob_me["lock_ended_notice"]
    assert notice["relationship_id"] == rel
    assert notice["partner"] is None  # "a deleted account"
    assert notice["ended_by"] == "partner"


async def test_the_ex_keeps_their_history_without_the_name(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _lock(client, alice, bob)
    await client.post("/lock/end", headers=bob.headers)  # Bob ended it
    await remove_account(client, alice)

    [entry] = await _history(client, bob)
    assert entry["partner"] is None
    assert entry["ended_by"] == "me"  # still Bob's own breakup


async def test_when_both_accounts_are_gone_the_lock_is_gone(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _lock(client, alice, bob)
    await remove_account(client, alice)
    assert await db.scalar(select(func.count()).select_from(Relationship)) == 1  # Bob's history
    await remove_account(client, bob)
    assert await db.scalar(select(func.count()).select_from(Relationship)) == 0


# --- The day-30 clean-up --------------------------------------------------------------------------


async def test_purge_removes_only_accounts_whose_date_has_passed(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    due, later, keeper = await new_user("Due"), await new_user("Later"), await new_user("Keeper")
    await _schedule(client, due)
    await _make_due(db)
    await _schedule(client, later)  # scheduled after: 30 days away

    assert await purge_due_accounts(db) == 1
    remaining = set((await db.scalars(select(User.first_name))).all())
    assert remaining == {"Later", "Keeper"}
    assert (await client.get("/me", headers=due.headers)).status_code == 401
    assert (await client.get("/me", headers=keeper.headers)).status_code == 200

    assert await purge_due_accounts(db) == 0  # nothing left to do


async def test_purge_skips_a_cancelled_deletion(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user()
    await _schedule(client, alice)
    await client.delete("/me/deletion", headers=alice.headers)
    await _make_due(db)  # no-op: nothing is scheduled
    assert await purge_due_accounts(db) == 0
    assert (await client.get("/me", headers=alice.headers)).status_code == 200
