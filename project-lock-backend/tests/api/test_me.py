import uuid
from datetime import UTC, datetime, timedelta

import httpx
import jwt
import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import settings
from app.db.models.refresh_token import RefreshToken
from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.user import User
from tests.conftest import SignupFn, bearer


async def _lock(db: AsyncSession, user_a: uuid.UUID, user_b: uuid.UUID, *, active: bool = True) -> Relationship:
    """Create a lock directly in the database (the invite endpoints do not exist yet)."""
    rel = Relationship(
        status="active" if active else "ended",
        ended_at=None if active else datetime.now(UTC),
        end_reason=None if active else "solo",
    )
    db.add(rel)
    await db.flush()
    db.add_all(
        [
            RelationshipMember(relationship_id=rel.id, user_id=user_a, active=active),
            RelationshipMember(relationship_id=rel.id, user_id=user_b, active=active),
        ]
    )
    await db.commit()
    return rel


async def test_me_single(client: httpx.AsyncClient, signup: SignupFn) -> None:
    tokens = await signup(first_name="Alice", last_name="Nguyen")
    resp = await client.get("/me", headers=bearer(tokens["access_token"]))
    assert resp.status_code == 200
    body = resp.json()
    # No password_hash.
    assert set(body) == {
        "id",
        "phone",
        "first_name",
        "last_name",
        "created_at",
        "phone_verified",
        "lock",
        "lock_ended_notice",
        "deletion",
        "photo_url",
        "share_photo",
    }
    assert body["phone_verified"] is True
    assert body["phone"] == "+14155550100"
    assert (body["first_name"], body["last_name"]) == ("Alice", "Nguyen")
    assert body["lock"] is None
    assert body["lock_ended_notice"] is None


async def test_me_locked_shows_the_same_lock_to_both(
    client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn
) -> None:
    alice = await signup(phone="+1 415 555 0100", first_name="Alice")
    bob = await signup(phone="+1 415 555 0101", first_name="Bob")
    alice_me = (await client.get("/me", headers=bearer(alice["access_token"]))).json()
    bob_me = (await client.get("/me", headers=bearer(bob["access_token"]))).json()
    rel = await _lock(db, uuid.UUID(alice_me["id"]), uuid.UUID(bob_me["id"]))

    alice_lock = (await client.get("/me", headers=bearer(alice["access_token"]))).json()["lock"]
    bob_lock = (await client.get("/me", headers=bearer(bob["access_token"]))).json()["lock"]

    assert alice_lock["relationship_id"] == bob_lock["relationship_id"] == str(rel.id)
    assert alice_lock["locked_at"] == bob_lock["locked_at"]
    assert alice_lock["partner"] == {"id": bob_me["id"], "first_name": "Bob", "last_name": "A", "photo_url": None}
    assert bob_lock["partner"] == {"id": alice_me["id"], "first_name": "Alice", "last_name": "A", "photo_url": None}


async def test_ended_lock_shows_single(client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn) -> None:
    alice = await signup(phone="+1 415 555 0100")
    bob = await signup(phone="+1 415 555 0101")
    ids = [
        uuid.UUID((await client.get("/me", headers=bearer(t["access_token"]))).json()["id"]) for t in (alice, bob)
    ]
    await _lock(db, *ids, active=False)
    assert (await client.get("/me", headers=bearer(alice["access_token"]))).json()["lock"] is None


async def test_no_token(client: httpx.AsyncClient) -> None:
    resp = await client.get("/me")
    assert resp.status_code == 401
    assert resp.json()["code"] == "NOT_AUTHENTICATED"
    assert resp.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize("header", ["Bearer garbage", "Bearer ", "Basic abc", "garbage"])
async def test_bad_authorization_header(client: httpx.AsyncClient, header: str) -> None:
    resp = await client.get("/me", headers={"Authorization": header})
    assert resp.status_code == 401
    assert resp.json()["code"] in {"NOT_AUTHENTICATED", "INVALID_TOKEN"}


async def test_refresh_token_is_not_an_access_token(client: httpx.AsyncClient, signup: SignupFn) -> None:
    tokens = await signup()
    resp = await client.get("/me", headers=bearer(tokens["refresh_token"]))
    assert resp.status_code == 401
    assert resp.json()["code"] == "INVALID_TOKEN"


async def test_expired_access_token(
    client: httpx.AsyncClient, signup: SignupFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    tokens = await signup()
    user_id = (await client.get("/me", headers=bearer(tokens["access_token"]))).json()["id"]
    monkeypatch.setattr(settings, "access_token_ttl_minutes", -1)
    expired = security.create_access_token(uuid.UUID(user_id))
    resp = await client.get("/me", headers=bearer(expired))
    assert resp.status_code == 401
    assert resp.json()["code"] == "INVALID_TOKEN"


async def test_token_for_a_deleted_user(client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn) -> None:
    tokens = await signup()
    await db.execute(delete(RefreshToken))
    await db.execute(delete(User))
    await db.commit()
    resp = await client.get("/me", headers=bearer(tokens["access_token"]))
    assert resp.status_code == 401
    assert resp.json()["code"] == "INVALID_TOKEN"


async def test_forged_token_for_another_user_is_rejected(client: httpx.AsyncClient, signup: SignupFn) -> None:
    await signup()
    claims = {"sub": str(uuid.uuid4()), "type": "access", "exp": datetime.now(UTC) + timedelta(minutes=5)}
    forged = jwt.encode(claims, "attacker-secret-that-is-long-enough-123", algorithm="HS256")
    assert (await client.get("/me", headers=bearer(forged))).status_code == 401
