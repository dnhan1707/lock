"""Notifications under simultaneous requests: only actions that really happened notify, each exactly once."""

import asyncio

import httpx

from tests.conftest import FakeExpo, NewUserFn, TestUser


async def _phone(client: httpx.AsyncClient, user: TestUser) -> None:
    resp = await client.put("/me/push-token", json={"token": f"ExponentPushToken[{user.first_name}]"}, headers=user.headers)
    assert resp.status_code == 204


async def test_two_people_accept_the_same_invite_at_once(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob, carol = await new_user("Alice"), await new_user("Bob"), await new_user("Carol")
    for u in (alice, bob, carol):
        await _phone(client, u)
    token = (await client.post("/invites", headers=alice.headers)).json()["token"]

    responses = await asyncio.gather(
        client.post(f"/invites/{token}/accept", headers=bob.headers),
        client.post(f"/invites/{token}/accept", headers=carol.headers),
    )
    winners = [u for u, r in zip((bob, carol), responses, strict=True) if r.status_code == 200]
    assert len(winners) == 1
    [msg] = await expo.sent()
    assert (msg["to"], msg["body"]) == ("ExponentPushToken[Alice]", f"{winners[0].first_name} accepted your invite.")


async def test_double_tap_accept_notifies_once(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _phone(client, alice)
    token = (await client.post("/invites", headers=alice.headers)).json()["token"]
    responses = await asyncio.gather(*(client.post(f"/invites/{token}/accept", headers=bob.headers) for _ in range(3)))
    assert [r.status_code for r in responses] == [200, 200, 200]
    assert len(await expo.sent()) == 1


async def test_both_end_the_lock_at_once(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    """One of them ends it; only the other one is told, once."""
    alice, bob = await new_user("Alice"), await new_user("Bob")
    for u in (alice, bob):
        await _phone(client, u)
    token = (await client.post("/invites", headers=alice.headers)).json()["token"]
    await client.post(f"/invites/{token}/accept", headers=bob.headers)
    await expo.clear()

    responses = await asyncio.gather(
        client.post("/lock/end", headers=alice.headers), client.post("/lock/end", headers=bob.headers)
    )
    assert sorted(r.status_code for r in responses) == [200, 409]
    [msg] = await expo.sent()
    ender, other = ("Alice", "Bob") if responses[0].status_code == 200 else ("Bob", "Alice")
    assert (msg["to"], msg["body"]) == (f"ExponentPushToken[{other}]", f"{ender} ended your lock.")


async def test_registering_a_phone_while_the_account_is_removed(
    client: httpx.AsyncClient, new_user: NewUserFn
) -> None:
    """Never a crash: the phone is either registered then removed with the account, or ignored."""
    alice = await new_user("Alice")
    responses = await asyncio.gather(
        client.delete("/me", headers=alice.headers),
        client.put("/me/push-token", json={"token": "ExponentPushToken[Alice]"}, headers=alice.headers),
    )
    assert responses[0].status_code == 204
    assert responses[1].status_code in (204, 401)
