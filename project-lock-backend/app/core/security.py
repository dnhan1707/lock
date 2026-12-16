"""Passwords, access tokens (JWT) and opaque tokens (refresh tokens, later invite tokens)."""

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from starlette.concurrency import run_in_threadpool

from app.core.config import settings

_hasher = PasswordHasher()

# Login checks a password even when the phone is unknown, so both cases take the same time
# and response timing cannot reveal which phone numbers have accounts.
_DUMMY_HASH = _hasher.hash("timing-equalizer-not-a-real-password")


# --- Passwords --------------------------------------------------------------------------------
# argon2 is deliberately slow (tens of milliseconds), so it runs in a worker thread
# instead of blocking the async event loop that serves every other request.


async def hash_password(password: str) -> str:
    return await run_in_threadpool(_hasher.hash, password)


async def verify_password(password_hash: str | None, password: str) -> bool:
    """Pass password_hash=None for an unknown user: it still does the slow check, then returns False."""

    def _verify() -> bool:
        try:
            matches = _hasher.verify(password_hash or _DUMMY_HASH, password)
        except (VerificationError, InvalidHashError):
            return False
        return matches and password_hash is not None

    return await run_in_threadpool(_verify)


def password_needs_rehash(password_hash: str) -> bool:
    """True when the hash was made with older argon2 settings and should be upgraded on next login."""
    return _hasher.check_needs_rehash(password_hash)


# --- Access tokens (JWT) ----------------------------------------------------------------------


def create_access_token(user_id: uuid.UUID) -> str:
    now = datetime.now(UTC)
    claims = {
        "sub": str(user_id),
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_ttl_minutes),
    }
    return jwt.encode(claims, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> uuid.UUID | None:
    """Return the user ID, or None if the token is invalid, expired, or not an access token."""
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "type"]},
        )
        if claims["type"] != "access":
            return None
        return uuid.UUID(claims["sub"])
    except (jwt.InvalidTokenError, ValueError):
        return None


# --- Opaque tokens ----------------------------------------------------------------------------
# A random string the client keeps. The database stores only its SHA-256, like a password,
# so someone reading the database cannot use the tokens. SHA-256 (not argon2) is fine here
# because the token is 256 random bits, not a guessable human password.


def new_opaque_token() -> tuple[str, bytes]:
    """Return (token for the client, hash for the database)."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def constant_time_equal(a: bytes, b: bytes) -> bool:
    """Compare secrets without leaking, through timing, how many leading bytes matched."""
    return secrets.compare_digest(a, b)
