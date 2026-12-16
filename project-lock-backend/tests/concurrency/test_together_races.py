"""Version 5 under simultaneous taps: done once, notified once, never a crash."""

import asyncio

import httpx
import pytest

from app.core.config import settings
from tests.conftest import FakeExpo, NewUserFn, TestUser


async def _couple(client: httpx.AsyncClient, new_user: NewUserFn) -> tuple[TestUser, TestUser]:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    for person in (alice, bob):
        await client.put("/me/push-token", json={"token": f"ExponentPushToken[{person.first_name}]"}, headers=person.headers)
    token = (await client.post("/invites", headers=alice.headers)).json()["token"]
    assert (await client.post(f"/invites/{token}/accept", headers=bob.headers)).status_code == 200
    return alice, bob


async def test_both_tick_off_the_same_plan_at_once(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user)
    plan = (await client.post("/lock/plans", json={"title": "Picnic"}, headers=alice.headers)).json()
    await expo.clear()
    responses = await asyncio.gather(
        client.patch(f"/lock/plans/{plan['id']}", json={"done": True}, headers=alice.headers),
        client.patch(f"/lock/plans/{plan['id']}", json={"done": True}, headers=bob.headers),
    )
    assert all(r.status_code == 200 for r in responses)
    done_at = {r.json()["done_at"] for r in responses}
    assert len(done_at) == 1  # done once: the second tap saw it already done
    assert len(await expo.sent()) == 1  # and only one person was told


async def test_adding_plans_at_once_respects_the_limit(
    client: httpx.AsyncClient, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "max_plans", 3)
    alice, bob = await _couple(client, new_user)
    responses = await asyncio.gather(
        *(client.post("/lock/plans", json={"title": f"Plan {i}"}, headers=(alice if i % 2 else bob).headers) for i in range(6))
    )
    assert sorted(r.status_code for r in responses) == [201, 201, 201, 409, 409, 409]
    assert len((await client.get("/lock/plans", headers=alice.headers)).json()["plans"]) == 3


async def test_claiming_while_the_wish_is_deleted(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user)
    wish = (await client.post("/wishlist", json={"title": "Lego"}, headers=bob.headers)).json()
    claim, delete = await asyncio.gather(
        client.put(f"/lock/partner-wishlist/{wish['id']}/claim", headers=alice.headers),
        client.delete(f"/wishlist/{wish['id']}", headers=bob.headers),
    )
    assert delete.status_code == 204
    assert claim.status_code in (204, 404)
    assert (await client.get("/lock/partner-wishlist", headers=alice.headers)).json()["wishes"] == []
