from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.refresh_token import RefreshToken
from tests.conftest import PASSWORD, SignupFn, bearer


async def _refresh(client: httpx.AsyncClient, token: str) -> httpx.Response:
    return await client.post("/auth/refresh", json={"refresh_token": token})


async def test_refresh_rotates_the_pair(client: httpx.AsyncClient, signup: SignupFn) -> None:
    tokens = await signup()
    resp = await _refresh(client, tokens["refresh_token"])
    assert resp.status_code == 200
    new = resp.json()
    assert new["refresh_token"] != tokens["refresh_token"]
    assert (await client.get("/me", headers=bearer(new["access_token"]))).status_code == 200
    # The new refresh token works.
    assert (await _refresh(client, new["refresh_token"])).status_code == 200


async def test_reusing_a_refresh_token_logs_out_every_session(client: httpx.AsyncClient, signup: SignupFn) -> None:
    tokens = await signup()
    other_session = (await client.post("/auth/login", json={"phone": "+1 415 555 0100", "password": PASSWORD})).json()
    rotated = (await _refresh(client, tokens["refresh_token"])).json()

    reuse = await _refresh(client, tokens["refresh_token"])  # the old one comes back: treated as stolen
    assert reuse.status_code == 401
    assert reuse.json()["code"] == "INVALID_REFRESH_TOKEN"

    assert (await _refresh(client, rotated["refresh_token"])).status_code == 401
    assert (await _refresh(client, other_session["refresh_token"])).status_code == 401


async def test_reuse_does_not_affect_other_users(client: httpx.AsyncClient, signup: SignupFn) -> None:
    alice = await signup(phone="+1 415 555 0100")
    bob = await signup(phone="+1 415 555 0101")
    await _refresh(client, alice["refresh_token"])
    await _refresh(client, alice["refresh_token"])  # reuse: kills Alice's sessions only
    assert (await _refresh(client, bob["refresh_token"])).status_code == 200


async def test_expired_refresh_token(client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn) -> None:
    tokens = await signup()
    await db.execute(update(RefreshToken).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    await db.commit()
    resp = await _refresh(client, tokens["refresh_token"])
    assert resp.status_code == 401
    assert resp.json()["code"] == "INVALID_REFRESH_TOKEN"


async def test_unknown_refresh_token(client: httpx.AsyncClient) -> None:
    resp = await _refresh(client, "does-not-exist")
    assert resp.status_code == 401
    assert resp.json()["code"] == "INVALID_REFRESH_TOKEN"


async def test_access_token_cannot_be_used_as_refresh_token(client: httpx.AsyncClient, signup: SignupFn) -> None:
    tokens = await signup()
    assert (await _refresh(client, tokens["access_token"])).status_code == 401


async def test_logout_revokes_the_refresh_token(client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn) -> None:
    tokens = await signup()
    resp = await client.post("/auth/logout", json={"refresh_token": tokens["refresh_token"]})
    assert resp.status_code == 204
    assert resp.content == b""
    assert (await db.scalar(select(RefreshToken.revoked_at))) is not None
    assert (await _refresh(client, tokens["refresh_token"])).status_code == 401


async def test_logout_twice_and_unknown_token_still_succeed(client: httpx.AsyncClient, signup: SignupFn) -> None:
    tokens = await signup()
    assert (await client.post("/auth/logout", json={"refresh_token": tokens["refresh_token"]})).status_code == 204
    assert (await client.post("/auth/logout", json={"refresh_token": tokens["refresh_token"]})).status_code == 204
    assert (await client.post("/auth/logout", json={"refresh_token": "unknown"})).status_code == 204


async def test_logging_out_after_reuse_detection_is_not_flagged(client: httpx.AsyncClient, signup: SignupFn) -> None:
    # Logging out an already-revoked token is a normal client action, not theft.
    tokens = await signup()
    rotated = (await _refresh(client, tokens["refresh_token"])).json()
    await client.post("/auth/logout", json={"refresh_token": tokens["refresh_token"]})
    assert (await _refresh(client, rotated["refresh_token"])).status_code == 200
