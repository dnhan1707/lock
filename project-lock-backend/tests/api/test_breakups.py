"""Version 2: ending a lock alone or together, the "your lock ended" notice, and history (versions/version2.md)."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.breakup_request import BreakupRequest
from tests.conftest import NewUserFn, TestUser


async def _lock(client: httpx.AsyncClient, a: TestUser, b: TestUser) -> str:
    token = (await client.post("/invites", headers=a.headers)).json()["token"]
    resp = await client.post(f"/invites/{token}/accept", headers=b.headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["relationship_id"]


async def _me(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any]:
    return (await client.get("/me", headers=user.headers)).json()


async def _history(client: httpx.AsyncClient, user: TestUser) -> list[dict[str, Any]]:
    resp = await client.get("/me/history", headers=user.headers)
    assert resp.status_code == 200
    return resp.json()["entries"]


async def _ask(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any]:
    resp = await client.post("/lock/breakup-requests", headers=user.headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _couple(client: httpx.AsyncClient, new_user: NewUserFn) -> tuple[TestUser, TestUser, str]:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    return alice, bob, await _lock(client, alice, bob)


# --- Ending alone -----------------------------------------------------------------------------


async def test_end_alone_frees_both_and_only_the_other_gets_the_notice(
    client: httpx.AsyncClient, new_user: NewUserFn
) -> None:
    alice, bob, rel = await _couple(client, new_user)

    resp = await client.post("/lock/end", headers=alice.headers)
    assert resp.status_code == 200
    entry = resp.json()
    assert entry["relationship_id"] == rel
    assert entry["ended_by"] == "me"
    assert entry["partner"]["first_name"] == "Bob"
    assert entry["ended_at"] is not None

    alice_me, bob_me = await _me(client, alice), await _me(client, bob)
    assert alice_me["lock"] is None and bob_me["lock"] is None
    assert alice_me["lock_ended_notice"] is None  # she did it; she knows
    notice = bob_me["lock_ended_notice"]
    assert notice["relationship_id"] == rel
    assert notice["ended_by"] == "partner"
    assert notice["partner"]["first_name"] == "Alice"


async def test_notice_is_shown_once(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, rel = await _couple(client, new_user)
    await client.post("/lock/end", headers=alice.headers)

    resp = await client.post("/me/lock-ended-notice/dismiss", json={"relationship_id": rel}, headers=bob.headers)
    assert resp.status_code == 204
    assert (await _me(client, bob))["lock_ended_notice"] is None
    # Repeating is harmless.
    resp = await client.post("/me/lock-ended-notice/dismiss", json={"relationship_id": rel}, headers=bob.headers)
    assert resp.status_code == 204


async def test_end_when_single(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    resp = await client.post("/lock/end", headers=(await new_user()).headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "NOT_LOCKED"


async def test_end_needs_login(client: httpx.AsyncClient) -> None:
    assert (await client.post("/lock/end")).status_code == 401


async def test_lock_again_right_away_with_the_same_person(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, first = await _couple(client, new_user)
    await client.post("/lock/end", headers=bob.headers)
    second = await _lock(client, alice, bob)
    assert second != first

    entries = await _history(client, alice)
    assert [e["relationship_id"] for e in entries] == [second, first]  # newest first
    assert entries[0]["ended_by"] is None and entries[0]["ended_at"] is None  # active
    assert entries[1]["ended_by"] == "partner"


async def test_lock_again_right_away_with_someone_new(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    carol = await new_user("Carol")
    await client.post("/lock/end", headers=alice.headers)
    await _lock(client, carol, bob)
    assert (await _me(client, bob))["lock"]["partner"]["first_name"] == "Carol"


# --- History wording, from each side ------------------------------------------------------------


async def test_history_words_each_side(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    await client.post("/lock/end", headers=alice.headers)
    assert [e["ended_by"] for e in await _history(client, alice)] == ["me"]
    assert [e["ended_by"] for e in await _history(client, bob)] == ["partner"]

    # Lock again, then end it together.
    await _lock(client, alice, bob)
    link = await _ask(client, bob)
    assert (await client.post(f"/breakups/{link['token']}/agree", headers=alice.headers)).status_code == 200
    assert [e["ended_by"] for e in await _history(client, alice)] == ["both", "me"]
    assert [e["ended_by"] for e in await _history(client, bob)] == ["both", "partner"]


async def test_history_of_a_new_user_is_empty(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    assert await _history(client, await new_user()) == []


async def test_history_is_private(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    carol = await new_user("Carol")
    assert await _history(client, carol) == []
    assert len(await _history(client, alice)) == len(await _history(client, bob)) == 1


# --- Ending together ----------------------------------------------------------------------------


async def test_together_flow(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, rel = await _couple(client, new_user)

    link = await _ask(client, alice)
    assert link["link"] == settings.breakup_link_base + link["token"]
    assert link["status"] == "pending"

    # Both see the request on their lock, each from their own side.
    a_req = (await client.get("/lock/breakup-requests/current", headers=alice.headers)).json()["request"]
    b_req = (await client.get("/lock/breakup-requests/current", headers=bob.headers)).json()["request"]
    assert a_req["created_by_me"] is True and b_req["created_by_me"] is False
    assert a_req["status"] == b_req["status"] == "pending"

    view = (await client.get(f"/breakups/{link['token']}", headers=bob.headers)).json()
    assert view["can_agree"] is True and view["reason"] is None
    assert view["sender"]["first_name"] == "Alice"

    resp = await client.post(f"/breakups/{link['token']}/agree", headers=bob.headers)
    assert resp.status_code == 200
    assert resp.json()["ended_by"] == "both"
    assert resp.json()["relationship_id"] == rel

    alice_me, bob_me = await _me(client, alice), await _me(client, bob)
    assert alice_me["lock"] is None and bob_me["lock"] is None
    # Alice learns from the notice; Bob just agreed, so he already knows.
    assert alice_me["lock_ended_notice"]["ended_by"] == "both"
    assert bob_me["lock_ended_notice"] is None
    # Once single, there is no current request any more.
    assert (await client.get("/lock/breakup-requests/current", headers=alice.headers)).json()["request"] is None


async def test_agree_twice_returns_the_same_result(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    token = (await _ask(client, alice))["token"]
    first = await client.post(f"/breakups/{token}/agree", headers=bob.headers)
    second = await client.post(f"/breakups/{token}/agree", headers=bob.headers)
    assert second.status_code == 200
    assert second.json() == first.json()


async def test_decline_keeps_the_lock_and_the_asker_sees_it(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    token = (await _ask(client, alice))["token"]

    resp = await client.post(f"/breakups/{token}/decline", headers=bob.headers)
    assert resp.status_code == 200
    assert resp.json() == {"status": "declined"}
    assert (await _me(client, alice))["lock"] is not None
    req = (await client.get("/lock/breakup-requests/current", headers=alice.headers)).json()["request"]
    assert req["status"] == "declined"
    # Declined links cannot be used any more.
    view = (await client.get(f"/breakups/{token}", headers=bob.headers)).json()
    assert view["reason"] == "closed"
    assert (await client.post(f"/breakups/{token}/agree", headers=bob.headers)).json()["code"] == "BREAKUP_LINK_CLOSED"


async def test_only_the_partner_can_use_the_link(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, _, _ = await _couple(client, new_user)
    carol = await new_user("Carol")
    token = (await _ask(client, alice))["token"]

    assert (await client.get(f"/breakups/{token}", headers=carol.headers)).json()["reason"] == "not_for_you"
    resp = await client.post(f"/breakups/{token}/agree", headers=carol.headers)
    assert resp.status_code == 403
    assert resp.json()["code"] == "BREAKUP_NOT_FOR_YOU"
    resp = await client.post(f"/breakups/{token}/decline", headers=carol.headers)
    assert resp.json()["code"] == "BREAKUP_NOT_FOR_YOU"
    assert (await _me(client, alice))["lock"] is not None


async def test_own_link(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, _, _ = await _couple(client, new_user)
    token = (await _ask(client, alice))["token"]
    assert (await client.get(f"/breakups/{token}", headers=alice.headers)).json()["reason"] == "own_link"
    resp = await client.post(f"/breakups/{token}/agree", headers=alice.headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "OWN_BREAKUP_LINK"


async def test_expired_link(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    token = (await _ask(client, alice))["token"]
    await db.execute(update(BreakupRequest).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    await db.commit()

    assert (await client.get(f"/breakups/{token}", headers=bob.headers)).json()["reason"] == "expired"
    resp = await client.post(f"/breakups/{token}/agree", headers=bob.headers)
    assert resp.status_code == 410
    assert resp.json()["code"] == "BREAKUP_LINK_EXPIRED"
    assert (await _me(client, bob))["lock"] is not None


async def test_unknown_link(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    resp = await client.get("/breakups/nope", headers=(await new_user()).headers)
    assert resp.status_code == 404
    assert resp.json()["code"] == "BREAKUP_LINK_NOT_FOUND"


async def test_a_new_request_replaces_the_old_one(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    old = (await _ask(client, alice))["token"]
    new = (await _ask(client, bob))["token"]  # either person: one open request per lock
    assert (await client.get(f"/breakups/{old}", headers=bob.headers)).json()["reason"] == "closed"
    assert (await client.get(f"/breakups/{new}", headers=alice.headers)).json()["can_agree"] is True


async def test_cancel(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, _ = await _couple(client, new_user)
    token = (await _ask(client, alice))["token"]

    # Only the person who asked can cancel.
    resp = await client.post("/lock/breakup-requests/current/cancel", headers=bob.headers)
    assert resp.json()["code"] == "NO_PENDING_BREAKUP_REQUEST"

    resp = await client.post("/lock/breakup-requests/current/cancel", headers=alice.headers)
    assert resp.status_code == 200
    assert resp.json()["status"] == "cancelled"
    assert (await client.get(f"/breakups/{token}", headers=bob.headers)).json()["reason"] == "closed"


async def test_ending_alone_closes_the_together_link(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob, _ = await _couple(client, new_user)
    token = (await _ask(client, alice))["token"]
    await client.post("/lock/end", headers=bob.headers)

    # The stored record says why the link stopped working.
    assert (await db.scalars(select(BreakupRequest.status))).all() == ["superseded"]

    view = (await client.get(f"/breakups/{token}", headers=bob.headers)).json()
    assert view["reason"] == "lock_ended"
    resp = await client.post(f"/breakups/{token}/agree", headers=bob.headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "LOCK_ALREADY_ENDED"
    # Bob's solo breakup is what history records.
    assert [e["ended_by"] for e in await _history(client, alice)] == ["partner"]


async def test_old_link_after_locking_again_does_not_end_the_new_lock(
    client: httpx.AsyncClient, new_user: NewUserFn
) -> None:
    alice, bob, _ = await _couple(client, new_user)
    token = (await _ask(client, alice))["token"]
    await client.post("/lock/end", headers=alice.headers)
    await _lock(client, alice, bob)

    resp = await client.post(f"/breakups/{token}/agree", headers=bob.headers)
    assert resp.json()["code"] == "LOCK_ALREADY_ENDED"
    assert (await _me(client, bob))["lock"] is not None


async def test_asking_when_single(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    resp = await client.post("/lock/breakup-requests", headers=(await new_user()).headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "NOT_LOCKED"
