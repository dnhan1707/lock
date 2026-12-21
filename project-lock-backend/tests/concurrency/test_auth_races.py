"""Requests fired at the same moment. asyncio.gather sends them together, and each gets its own
database connection, so they really overlap inside Postgres."""

import asyncio

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.refresh_token import RefreshToken
from app.db.models.user import User
from tests.conftest import CODE, PASSWORD, SignupFn


async def test_simultaneous_signups_with_one_phone_create_one_user(
    client: httpx.AsyncClient, db: AsyncSession
) -> None:
    assert (await client.post("/auth/signup/code", json={"phone": "+1 415 555 0100"})).status_code == 200
    payloads = [
        {"phone": fmt, "password": PASSWORD, "first_name": "A", "last_name": "B", "code": CODE}
        for fmt in ["+1 415 555 0100", "(415) 555-0100", "4155550100", "+14155550100", "415.555.0100"]
    ]
    responses = await asyncio.gather(*(client.post("/auth/signup", json=p) for p in payloads))

    codes = sorted(r.status_code for r in responses)
    assert codes == [201, 409, 409, 409, 409]
    assert all(r.json()["code"] == "PHONE_TAKEN" for r in responses if r.status_code == 409)
    assert await db.scalar(select(func.count()).select_from(User)) == 1
    assert await db.scalar(select(func.count()).select_from(RefreshToken)) == 1


async def test_same_refresh_token_twice_at_once_succeeds_only_once(
    client: httpx.AsyncClient, signup: SignupFn
) -> None:
    tokens = await signup()
    responses = await asyncio.gather(
        *(client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}) for _ in range(2))
    )
    assert sorted(r.status_code for r in responses) == [200, 401]


async def test_many_refreshes_at_once_never_issue_two_live_sessions(
    client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn
) -> None:
    tokens = await signup()
    responses = await asyncio.gather(
        *(client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}) for _ in range(5))
    )
    assert [r.status_code for r in responses].count(200) == 1
    # The losers count as reuse, so every session ends up revoked: no token is left usable.
    live = await db.scalar(select(func.count()).select_from(RefreshToken).where(RefreshToken.revoked_at.is_(None)))
    assert live == 0
