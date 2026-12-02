import httpx
import pytest
from argon2 import PasswordHasher
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.user import User
from tests.conftest import PASSWORD, SignupFn, bearer


async def test_login_with_another_phone_format(client: httpx.AsyncClient, signup: SignupFn) -> None:
    await signup(phone="(415) 555-0100")
    resp = await client.post("/auth/login", json={"phone": "+1 415 555 0100", "password": PASSWORD})
    assert resp.status_code == 200
    me = await client.get("/me", headers=bearer(resp.json()["access_token"]))
    assert me.json()["phone"] == "+14155550100"


@pytest.mark.parametrize(
    ("phone", "password"),
    [
        ("+1 415 555 0100", "wrong password"),  # wrong password
        ("+1 415 555 0199", PASSWORD),  # unknown phone
        ("not a phone", PASSWORD),  # unparseable phone
        ("+1 415 555 0100", ""),  # empty password
    ],
)
async def test_failures_all_look_the_same(client: httpx.AsyncClient, signup: SignupFn, phone: str, password: str) -> None:
    await signup(phone="+1 415 555 0100")
    resp = await client.post("/auth/login", json={"phone": phone, "password": password})
    assert resp.status_code == 401
    assert resp.json()["code"] == "INVALID_CREDENTIALS"


async def test_each_login_is_a_separate_session(client: httpx.AsyncClient, signup: SignupFn) -> None:
    first = await signup()
    second = (await client.post("/auth/login", json={"phone": "+1 415 555 0100", "password": PASSWORD})).json()
    assert first["refresh_token"] != second["refresh_token"]
    # Logging out one session does not end the other.
    await client.post("/auth/logout", json={"refresh_token": first["refresh_token"]})
    assert (await client.post("/auth/refresh", json={"refresh_token": second["refresh_token"]})).status_code == 200


async def test_old_password_hash_is_upgraded_on_login(
    client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn
) -> None:
    await signup()
    weak_hash = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1).hash(PASSWORD)
    user = await db.scalar(select(User))
    assert user is not None
    user.password_hash = weak_hash
    await db.commit()

    resp = await client.post("/auth/login", json={"phone": "+1 415 555 0100", "password": PASSWORD})
    assert resp.status_code == 200
    await db.refresh(user)
    assert user.password_hash != weak_hash
    assert (await client.post("/auth/login", json={"phone": "+1 415 555 0100", "password": PASSWORD})).status_code == 200
