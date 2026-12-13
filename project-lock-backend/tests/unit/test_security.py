import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core import security
from app.core.config import settings


async def test_password_hash_roundtrip() -> None:
    hashed = await security.hash_password("s3cret-password")
    assert hashed != "s3cret-password"
    assert hashed.startswith("$argon2")
    assert await security.verify_password(hashed, "s3cret-password")
    assert not await security.verify_password(hashed, "wrong-password")


async def test_same_password_gets_different_hashes() -> None:
    # argon2 adds a random salt, so equal passwords do not produce equal hashes.
    assert await security.hash_password("same") != await security.hash_password("same")


async def test_verify_with_no_user_is_false_even_for_the_dummy_password() -> None:
    assert not await security.verify_password(None, "timing-equalizer-not-a-real-password")
    assert not await security.verify_password(None, "anything")


async def test_verify_with_garbage_hash_is_false() -> None:
    assert not await security.verify_password("not-a-hash", "anything")


def test_access_token_roundtrip() -> None:
    user_id = uuid.uuid4()
    assert security.decode_access_token(security.create_access_token(user_id)) == user_id


def test_expired_access_token_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "access_token_ttl_minutes", -1)
    assert security.decode_access_token(security.create_access_token(uuid.uuid4())) is None


def test_token_signed_with_another_secret_is_rejected() -> None:
    claims = {"sub": str(uuid.uuid4()), "type": "access", "exp": datetime.now(UTC) + timedelta(minutes=5)}
    forged = jwt.encode(claims, "x" * 40, algorithm="HS256")
    assert security.decode_access_token(forged) is None


def test_token_with_wrong_type_is_rejected() -> None:
    claims = {"sub": str(uuid.uuid4()), "type": "refresh", "exp": datetime.now(UTC) + timedelta(minutes=5)}
    assert security.decode_access_token(jwt.encode(claims, settings.jwt_secret, algorithm="HS256")) is None


def test_token_with_alg_none_is_rejected() -> None:
    claims = {"sub": str(uuid.uuid4()), "type": "access", "exp": datetime.now(UTC) + timedelta(minutes=5)}
    assert security.decode_access_token(jwt.encode(claims, None, algorithm="none")) is None


@pytest.mark.parametrize("token", ["", "garbage", "a.b.c"])
def test_malformed_tokens_are_rejected(token: str) -> None:
    assert security.decode_access_token(token) is None


def test_opaque_token_is_random_and_hash_matches() -> None:
    token1, hash1 = security.new_opaque_token()
    token2, _ = security.new_opaque_token()
    assert token1 != token2
    assert len(token1) >= 40
    assert security.hash_token(token1) == hash1
    assert len(hash1) == 32  # SHA-256
