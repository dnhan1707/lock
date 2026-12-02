import httpx
import pytest

from app.core.config import settings
from tests.conftest import NewUserFn


async def test_unlock_frees_both_and_they_can_lock_again(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user(), await new_user()
    token = (await client.post("/invites", headers=alice.headers)).json()["token"]
    first = (await client.post(f"/invites/{token}/accept", headers=bob.headers)).json()

    assert (await client.post("/dev/unlock", headers=bob.headers)).status_code == 204
    assert (await client.get("/me", headers=alice.headers)).json()["lock"] is None
    assert (await client.get("/me", headers=bob.headers)).json()["lock"] is None

    token = (await client.post("/invites", headers=alice.headers)).json()["token"]
    second = await client.post(f"/invites/{token}/accept", headers=bob.headers)
    assert second.status_code == 200
    assert second.json()["relationship_id"] != first["relationship_id"]  # a new lock; the old one is history


async def test_unlock_when_single(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    resp = await client.post("/dev/unlock", headers=(await new_user()).headers)
    assert resp.status_code == 409
    assert resp.json()["code"] == "NOT_LOCKED"


async def test_unlock_needs_login(client: httpx.AsyncClient) -> None:
    assert (await client.post("/dev/unlock")).status_code == 401


async def test_dev_routes_do_not_exist_in_production(
    client: httpx.AsyncClient, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = await new_user()
    monkeypatch.setattr(settings, "app_env", "production")
    resp = await client.post("/dev/unlock", headers=user.headers)
    assert resp.status_code == 404
    assert resp.json()["code"] == "NOT_FOUND"
