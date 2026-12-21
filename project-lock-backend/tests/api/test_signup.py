import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.refresh_token import RefreshToken
from app.db.models.user import User
from tests.conftest import CODE, PASSWORD, SignupFn


async def test_signup_creates_user_and_returns_tokens(client: httpx.AsyncClient, db: AsyncSession) -> None:
    sent = await client.post("/auth/signup/code", json={"phone": "(415) 555-0100"})
    assert sent.status_code == 200
    assert sent.json() == {"expires_in": 600, "resend_in": 30}
    assert await db.scalar(select(func.count()).select_from(User)) == 0  # nothing until the code is entered

    resp = await client.post(
        "/auth/signup",
        json={
            "phone": "(415) 555-0100",
            "password": PASSWORD,
            "first_name": "  Alice ",
            "last_name": "Nguyen",
            "code": CODE,
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 900
    assert body["access_token"] and body["refresh_token"]

    user = await db.scalar(select(User))
    assert user is not None
    assert user.phone == "+14155550100"
    assert user.first_name == "Alice"  # trimmed
    assert user.phone_verified_at is not None
    assert user.password_hash.startswith("$argon2") and PASSWORD not in user.password_hash

    token = await db.scalar(select(RefreshToken))
    assert token is not None and token.user_id == user.id
    assert body["refresh_token"].encode() != token.token_hash  # only the hash is stored


async def test_same_phone_in_another_format_is_taken(client: httpx.AsyncClient, signup: SignupFn) -> None:
    await signup(phone="(415) 555-0100")
    sent = await client.post("/auth/signup/code", json={"phone": "+1 415 555 0100"})
    assert sent.status_code == 409
    assert sent.json()["code"] == "PHONE_TAKEN"
    resp = await client.post(
        "/auth/signup",
        json={"phone": "+1 415 555 0100", "password": PASSWORD, "first_name": "B", "last_name": "B", "code": CODE},
    )
    assert resp.status_code == 409
    assert resp.json()["code"] == "PHONE_TAKEN"


async def test_region_is_used_for_numbers_without_plus(client: httpx.AsyncClient, db: AsyncSession) -> None:
    sent = await client.post("/auth/signup/code", json={"phone": "0912 345 678", "region": "vn"})
    assert sent.status_code == 200
    resp = await client.post(
        "/auth/signup",
        json={
            "phone": "0912 345 678",
            "region": "vn",
            "password": PASSWORD,
            "first_name": "A",
            "last_name": "B",
            "code": CODE,
        },
    )
    assert resp.status_code == 201
    assert await db.scalar(select(User.phone)) == "+84912345678"


async def test_invalid_phone(client: httpx.AsyncClient) -> None:
    sent = await client.post("/auth/signup/code", json={"phone": "12345"})
    assert sent.status_code == 422
    assert sent.json()["code"] == "INVALID_PHONE"
    resp = await client.post(
        "/auth/signup",
        json={"phone": "12345", "password": PASSWORD, "first_name": "A", "last_name": "B", "code": CODE},
    )
    assert resp.status_code == 422
    assert resp.json()["code"] == "INVALID_PHONE"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("password", "short"),
        ("password", "x" * 129),
        ("first_name", "   "),
        ("last_name", "x" * 51),
        ("region", "USA"),
    ],
)
async def test_field_rules(client: httpx.AsyncClient, field: str, value: str) -> None:
    payload = {
        "phone": "+1 415 555 0100",
        "password": PASSWORD,
        "first_name": "A",
        "last_name": "B",
        "code": CODE,
        field: value,
    }
    resp = await client.post("/auth/signup", json=payload)
    assert resp.status_code == 422
    body = resp.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert body["details"][0]["loc"] == ["body", field]


@pytest.mark.parametrize("missing", ["phone", "password", "first_name", "last_name", "code"])
async def test_required_fields(client: httpx.AsyncClient, missing: str) -> None:
    payload = {"phone": "+1 415 555 0100", "password": PASSWORD, "first_name": "A", "last_name": "B", "code": CODE}
    del payload[missing]
    resp = await client.post("/auth/signup", json=payload)
    assert resp.status_code == 422
    assert resp.json()["details"][0]["loc"] == ["body", missing]


async def test_validation_errors_never_echo_the_password(client: httpx.AsyncClient) -> None:
    secret = "tiny7"  # too short, so it fails validation
    resp = await client.post(
        "/auth/signup",
        json={"phone": "+1 415 555 0100", "password": secret, "first_name": "A", "last_name": "B", "code": CODE},
    )
    assert resp.status_code == 422
    assert secret not in resp.text
