"""The invite flow from versions/version1.md, one request at a time."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.invite import Invite
from app.db.models.relationship import Relationship, RelationshipMember
from tests.conftest import NewUserFn, TestUser


async def _invite(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any]:
    resp = await client.post("/invites", headers=user.headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _accept(client: httpx.AsyncClient, user: TestUser, token: str) -> httpx.Response:
    return await client.post(f"/invites/{token}/accept", headers=user.headers)


async def _current(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any] | None:
    return (await client.get("/invites/current", headers=user.headers)).json()["invite"]


async def _expire_all(db: AsyncSession) -> None:
    await db.execute(update(Invite).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    await db.commit()


# --- The happy path ---------------------------------------------------------------------------


async def test_full_flow_invite_view_accept(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")

    created = await _invite(client, alice)
    assert created["status"] == "pending"
    assert created["link"] == settings.invite_link_base + created["token"]
    expires = datetime.fromisoformat(created["expires_at"])
    assert timedelta(hours=23, minutes=59) < expires - datetime.now(UTC) <= timedelta(hours=24)

    view = (await client.get(f"/invites/{created['token']}", headers=bob.headers)).json()
    assert view["status"] == "pending"
    assert view["sender"] == {"id": alice.id, "first_name": "Alice", "last_name": "A"}
    assert view["can_accept"] is True and view["reason"] is None

    resp = await _accept(client, bob, created["token"])
    assert resp.status_code == 200
    lock = resp.json()
    assert lock["partner"]["id"] == alice.id

    # Both see the same lock.
    alice_me = (await client.get("/me", headers=alice.headers)).json()
    bob_me = (await client.get("/me", headers=bob.headers)).json()
    assert alice_me["lock"]["relationship_id"] == bob_me["lock"]["relationship_id"] == lock["relationship_id"]
    assert alice_me["lock"]["partner"]["id"] == bob.id
    assert bob_me["lock"]["partner"]["id"] == alice.id

    # The sender's waiting screen sees who accepted.
    current = await _current(client, alice)
    assert current is not None
    assert current["status"] == "accepted"
    assert current["responder"]["id"] == bob.id
    assert current["resolved_at"] is not None


async def test_accept_writes_the_rows_described_in_database_md(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob = await new_user(), await new_user()
    token = (await _invite(client, alice))["token"]
    lock = (await _accept(client, bob, token)).json()

    relationship = await db.get(Relationship, lock["relationship_id"])
    assert relationship is not None and relationship.status == "active" and relationship.ended_at is None
    members = (await db.scalars(select(RelationshipMember).where(RelationshipMember.active))).all()
    assert {str(m.user_id) for m in members} == {alice.id, bob.id}
    invite = await db.scalar(select(Invite))
    assert invite is not None
    assert (invite.status, str(invite.responder_id), str(invite.relationship_id)) == (
        "accepted",
        bob.id,
        lock["relationship_id"],
    )
    assert invite.token_hash != token.encode()  # only the hash is stored


async def test_accepting_twice_returns_the_same_lock(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user(), await new_user()
    token = (await _invite(client, alice))["token"]
    first = await _accept(client, bob, token)
    second = await _accept(client, bob, token)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()


async def test_decline(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    token = (await _invite(client, alice))["token"]

    resp = await client.post(f"/invites/{token}/decline", headers=bob.headers)
    assert resp.status_code == 200
    assert resp.json() == {"status": "declined"}

    current = await _current(client, alice)
    assert current is not None
    assert current["status"] == "declined"
    assert current["responder"]["first_name"] == "Bob"

    # Declining again is harmless; accepting after declining is not possible.
    assert (await client.post(f"/invites/{token}/decline", headers=bob.headers)).status_code == 200
    resp = await _accept(client, bob, token)
    assert resp.status_code == 409 and resp.json()["code"] == "INVITE_CLOSED"
    view = (await client.get(f"/invites/{token}", headers=bob.headers)).json()
    assert (view["status"], view["can_accept"], view["reason"]) == ("declined", False, "closed")


# --- Sender side ------------------------------------------------------------------------------


async def test_current_is_null_before_any_invite(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    assert await _current(client, await new_user()) is None


async def test_new_invite_replaces_the_old_one(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user(), await new_user()
    old = await _invite(client, alice)
    new = await _invite(client, alice)
    assert new["token"] != old["token"]

    current = await _current(client, alice)
    assert current is not None and current["id"] == new["id"] and current["status"] == "pending"

    resp = await _accept(client, bob, old["token"])
    assert resp.status_code == 409 and resp.json()["code"] == "INVITE_CLOSED"
    assert (await _accept(client, bob, new["token"])).status_code == 200


async def test_cancel(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user(), await new_user()
    token = (await _invite(client, alice))["token"]

    resp = await client.post("/invites/current/cancel", headers=alice.headers)
    assert resp.status_code == 200
    assert resp.json()["status"] == "cancelled"

    resp = await client.post("/invites/current/cancel", headers=alice.headers)
    assert resp.status_code == 409 and resp.json()["code"] == "NO_PENDING_INVITE"
    resp = await _accept(client, bob, token)
    assert resp.status_code == 409 and resp.json()["code"] == "INVITE_CLOSED"


async def test_cancel_with_no_invite(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    resp = await client.post("/invites/current/cancel", headers=(await new_user()).headers)
    assert resp.status_code == 409 and resp.json()["code"] == "NO_PENDING_INVITE"


async def test_locked_user_cannot_create_an_invite(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _accept(client, bob, (await _invite(client, alice))["token"])

    resp = await client.post("/invites", headers=alice.headers)
    assert resp.status_code == 409
    body = resp.json()
    assert body["code"] == "ALREADY_LOCKED"
    assert body["details"]["partner"]["id"] == bob.id


# --- Expiry -----------------------------------------------------------------------------------


async def test_expired_invite(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice, bob = await new_user(), await new_user()
    token = (await _invite(client, alice))["token"]
    await _expire_all(db)

    view = (await client.get(f"/invites/{token}", headers=bob.headers)).json()
    assert (view["status"], view["can_accept"], view["reason"]) == ("expired", False, "expired")
    for action in ("accept", "decline"):
        resp = await client.post(f"/invites/{token}/{action}", headers=bob.headers)
        assert resp.status_code == 410 and resp.json()["code"] == "INVITE_EXPIRED"

    current = await _current(client, alice)
    assert current is not None and current["status"] == "expired"
    resp = await client.post("/invites/current/cancel", headers=alice.headers)
    assert resp.status_code == 409 and resp.json()["code"] == "NO_PENDING_INVITE"

    # The sender can simply make a new one.
    assert (await _accept(client, bob, (await _invite(client, alice))["token"])).status_code == 200


# --- Who may accept ---------------------------------------------------------------------------


async def test_own_invite(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user()
    token = (await _invite(client, alice))["token"]

    view = (await client.get(f"/invites/{token}", headers=alice.headers)).json()
    assert (view["can_accept"], view["reason"]) == (False, "own_invite")
    for action in ("accept", "decline"):
        resp = await client.post(f"/invites/{token}/{action}", headers=alice.headers)
        assert resp.status_code == 409 and resp.json()["code"] == "OWN_INVITE"


async def test_locked_user_cannot_accept_another_invite(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, carol = await new_user("Alice"), await new_user("Bob"), await new_user("Carol")
    carol_token = (await _invite(client, carol))["token"]
    await _accept(client, bob, (await _invite(client, alice))["token"])

    view = (await client.get(f"/invites/{carol_token}", headers=bob.headers)).json()
    assert (view["can_accept"], view["reason"]) == (False, "you_are_locked")
    resp = await _accept(client, bob, carol_token)
    assert resp.status_code == 409
    assert resp.json()["code"] == "ALREADY_LOCKED"
    assert resp.json()["details"]["partner"]["first_name"] == "Alice"


async def test_link_reaching_a_third_person_after_accept(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, carol = await new_user(), await new_user(), await new_user()
    token = (await _invite(client, alice))["token"]
    await _accept(client, bob, token)

    view = (await client.get(f"/invites/{token}", headers=carol.headers)).json()
    assert (view["status"], view["can_accept"], view["reason"]) == ("accepted", False, "closed")
    resp = await _accept(client, carol, token)
    assert resp.status_code == 409 and resp.json()["code"] == "INVITE_CLOSED"


async def test_both_sent_invites_then_one_accepts(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    """version1.md: 'Both send links to each other'."""
    alice, bob = await new_user("Alice"), await new_user("Bob")
    alice_token = (await _invite(client, alice))["token"]
    bob_token = (await _invite(client, bob))["token"]

    assert (await _accept(client, bob, alice_token)).status_code == 200

    # Bob's own invite was closed by the lock.
    bob_current = await _current(client, bob)
    assert bob_current is not None and bob_current["status"] == "superseded"

    # Alice then opens Bob's link: she is told she is already locked with Bob, not given an error screen.
    view = (await client.get(f"/invites/{bob_token}", headers=alice.headers)).json()
    assert (view["can_accept"], view["reason"]) == (False, "you_are_locked")
    resp = await _accept(client, alice, bob_token)
    assert resp.status_code == 409
    assert resp.json()["code"] == "ALREADY_LOCKED"
    assert resp.json()["details"]["partner"]["id"] == bob.id

    assert await db.scalar(select(func.count()).select_from(Relationship)) == 1


async def test_lock_supersedes_only_the_two_peoples_invites(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, carol = await new_user(), await new_user(), await new_user()
    token = (await _invite(client, alice))["token"]
    await _invite(client, carol)
    await _accept(client, bob, token)
    carol_current = await _current(client, carol)
    assert carol_current is not None and carol_current["status"] == "pending"


# --- Bad input and auth -----------------------------------------------------------------------


async def test_unknown_token(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    bob = await new_user()
    for method, path in [("GET", "/invites/nope"), ("POST", "/invites/nope/accept"), ("POST", "/invites/nope/decline")]:
        resp = await client.request(method, path, headers=bob.headers)
        assert resp.status_code == 404, path
        assert resp.json()["code"] == "INVITE_NOT_FOUND"


async def test_overlong_token_is_rejected(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    resp = await client.get("/invites/" + "x" * 200, headers=(await new_user()).headers)
    assert resp.status_code == 422


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/invites"),
        ("GET", "/invites/current"),
        ("POST", "/invites/current/cancel"),
        ("GET", "/invites/sometoken"),
        ("POST", "/invites/sometoken/accept"),
        ("POST", "/invites/sometoken/decline"),
    ],
)
async def test_every_invite_route_needs_login(client: httpx.AsyncClient, method: str, path: str) -> None:
    resp = await client.request(method, path)
    assert resp.status_code == 401
    assert resp.json()["code"] == "NOT_AUTHENTICATED"


async def test_view_does_not_leak_the_sender_phone(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user(), await new_user()
    token = (await _invite(client, alice))["token"]
    view = await client.get(f"/invites/{token}", headers=bob.headers)
    assert "+1415" not in view.text
    assert set(view.json()["sender"]) == {"id", "first_name", "last_name"}
