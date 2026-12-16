"""Phone codes under requests fired at the same moment."""

import asyncio

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.phone_code import PhoneCode
from tests.conftest import CODE, SignupFn

PHONE = "+1 415 555 0100"


async def test_many_wrong_guesses_at_once_never_exceed_the_limit(client: httpx.AsyncClient, db: AsyncSession) -> None:
    # Signup, because there is no user row yet: only the lock on the code row keeps the count right.
    await client.post("/auth/signup/code", json={"phone": PHONE})
    guesses = [
        {"phone": PHONE, "code": f"WRONG{i}", "password": "a password", "first_name": "A", "last_name": "B"}
        for i in range(10)
    ]
    responses = await asyncio.gather(*(client.post("/auth/signup", json=g) for g in guesses))

    codes = sorted(r.json()["code"] for r in responses)
    limit = settings.verification_max_attempts
    assert codes == ["INVALID_CODE"] * limit + ["TOO_MANY_ATTEMPTS"] * (10 - limit)
    row = await db.scalar(select(PhoneCode))
    assert row is not None and row.attempts == limit


async def test_many_code_requests_at_once_send_one_code(client: httpx.AsyncClient) -> None:
    responses = await asyncio.gather(*(client.post("/auth/signup/code", json={"phone": PHONE}) for _ in range(5)))
    assert sorted(r.status_code for r in responses) == [200, 429, 429, 429, 429]


async def test_one_reset_code_used_twice_at_once_works_once(client: httpx.AsyncClient, signup: SignupFn) -> None:
    await signup(phone=PHONE)
    await client.post("/auth/password-reset/code", json={"phone": PHONE})
    responses = await asyncio.gather(
        *(
            client.post("/auth/password-reset", json={"phone": PHONE, "code": CODE, "new_password": f"password {i}"})
            for i in range(2)
        )
    )
    assert sorted(r.status_code for r in responses) == [200, 400]
