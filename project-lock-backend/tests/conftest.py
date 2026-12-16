"""Shared test setup.

Tests run against a separate database, `<your db name>_test` (for example `lock_test`), on the same
Postgres server. It is dropped and rebuilt from the Alembic migrations at the start of every run, and
every table is emptied before each test that uses the database. Your development data is never touched.

Override the database with TEST_DATABASE_URL if needed.
"""

import asyncio
import os
import uuid
from datetime import UTC, datetime, timedelta
from collections.abc import AsyncIterator, Awaitable, Callable
from pathlib import Path
from typing import Any

import asyncpg
import pytest
from sqlalchemy.engine import make_url

# Point the app at the test database BEFORE anything imports app.db.session,
# because the engine is created from settings.database_url at import time.
from app.core.config import settings

if settings.app_env == "production":
    raise RuntimeError("Refusing to run tests with APP_ENV=production")

_dev_url = make_url(settings.database_url)
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL") or _dev_url.set(
    database=f"{_dev_url.database}_test"
).render_as_string(hide_password=False)
settings.database_url = TEST_DATABASE_URL
# Tests use their own fixed phone code, whatever .env says. CODE is what "the user types".
CODE = "TESTCODE"
settings.verification_fixed_code = CODE

import httpx  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from sqlalchemy import text, update  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.db.base import Base  # noqa: E402
from app.db.models.user import User  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services import photos, push  # noqa: E402
from app.services.accounts import purge_due_accounts  # noqa: E402
from app.services.photo_store import MemoryPhotoStore  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parent.parent
PASSWORD = "correct horse battery"


async def _recreate_database() -> None:
    url = make_url(TEST_DATABASE_URL)
    conn = await asyncpg.connect(
        user=url.username, password=url.password, host=url.host, port=url.port or 5432, database="postgres"
    )
    try:
        await conn.execute(f'DROP DATABASE IF EXISTS "{url.database}" WITH (FORCE)')
        await conn.execute(f'CREATE DATABASE "{url.database}"')
    finally:
        await conn.close()


@pytest.fixture(scope="session")
def test_database() -> None:
    """Fresh test database built by the real migrations.

    It also runs downgrade then upgrade again, so a broken downgrade() fails the run.
    This fixture is sync on purpose: Alembic starts its own event loop with asyncio.run().
    """
    asyncio.run(_recreate_database())
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


@pytest.fixture
async def clean_db(test_database: None) -> None:
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    async with engine.begin() as conn:
        await conn.execute(text(f"TRUNCATE {tables} CASCADE"))


class FakeExpo:
    """Stands in for Expo's push service: records every message instead of sending it.

    `tickets` decides Expo's answer for each message (default: accepted). Set `broken` to make it fail.
    """

    def __init__(self) -> None:
        self.messages: list[dict[str, Any]] = []
        self.broken = False
        self.gone: set[str] = set()  # tokens Expo says are no longer installed

    async def send(self, messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if self.broken:
            raise httpx.ConnectError("push service down")
        self.messages.extend(messages)
        return [
            {"status": "error", "message": "gone", "details": {"error": "DeviceNotRegistered"}}
            if m["to"] in self.gone
            else {"status": "ok", "id": "ticket"}
            for m in messages
        ]

    async def sent(self) -> list[dict[str, Any]]:
        """Every message sent so far, after waiting for background sending to finish."""
        await push.drain()
        return list(self.messages)

    async def clear(self) -> None:
        """Forget what was sent so far (after it has all been sent)."""
        await push.drain()
        self.messages.clear()


@pytest.fixture(autouse=True)
def photo_store(monkeypatch: pytest.MonkeyPatch) -> MemoryPhotoStore:
    """Photos are kept in memory in tests: nothing is written to disk."""
    store = MemoryPhotoStore()
    monkeypatch.setattr(photos, "store", store)
    return store


@pytest.fixture(autouse=True)
def expo(monkeypatch: pytest.MonkeyPatch) -> FakeExpo:
    """Every test gets a fake push service, so nothing is ever sent for real."""
    fake = FakeExpo()
    monkeypatch.setattr(push, "send", fake.send)
    return fake


@pytest.fixture
async def client(clean_db: None) -> AsyncIterator[httpx.AsyncClient]:
    """Calls the app in-process (no server, no network), with an empty database."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    await push.drain()  # nothing sent by this test may run into the next one


@pytest.fixture
async def db(clean_db: None) -> AsyncIterator[AsyncSession]:
    """A database session for setting up or checking rows directly."""
    async with SessionLocal() as session:
        yield session


SignupFn = Callable[..., Awaitable[dict[str, Any]]]


@pytest.fixture
def signup(client: httpx.AsyncClient) -> SignupFn:
    """Create a user through the API (ask for a code, then sign up with it) and return its token pair.
    Each call needs a different phone. The user's number is verified."""

    async def _signup(
        phone: str = "+1 415 555 0100", password: str = PASSWORD, first_name: str = "Alice", last_name: str = "A"
    ) -> dict[str, Any]:
        sent = await client.post("/auth/signup/code", json={"phone": phone})
        assert sent.status_code == 200, sent.text
        resp = await client.post(
            "/auth/signup",
            json={
                "phone": phone,
                "password": password,
                "first_name": first_name,
                "last_name": last_name,
                "code": CODE,
            },
        )
        assert resp.status_code == 201, resp.text
        return resp.json()

    return _signup


def bearer(access_token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {access_token}"}


class TestUser:
    """A signed-up user: its id, name, tokens, and ready-made auth headers."""

    __test__ = False  # not a test class, despite the name

    def __init__(self, tokens: dict[str, Any], me: dict[str, Any]) -> None:
        self.tokens = tokens
        self.id: str = me["id"]
        self.first_name: str = me["first_name"]
        self.headers = bearer(tokens["access_token"])


NewUserFn = Callable[..., Awaitable[TestUser]]


async def remove_account(client: httpx.AsyncClient, user: TestUser) -> None:
    """Remove an account the only way there is since Version 4: ask for deletion, move the date into the
    past, and run the day-30 clean-up. Uses its own session, so it can race other requests."""
    resp = await client.post("/me/deletion", headers=user.headers)
    assert resp.status_code == 200, resp.text
    async with SessionLocal() as session:
        await session.execute(
            update(User).where(User.id == uuid.UUID(user.id)).values(delete_after=datetime.now(UTC) - timedelta(seconds=1))
        )
        await session.commit()
        await purge_due_accounts(session)


@pytest.fixture
def new_user(client: httpx.AsyncClient, signup: SignupFn) -> NewUserFn:
    """`alice = await new_user("Alice")` creates a user with a unique phone number."""
    counter = iter(range(100, 10_000))

    async def _new_user(first_name: str = "User") -> TestUser:
        tokens = await signup(phone=f"+1 415 555 {next(counter):04d}", first_name=first_name)
        me = (await client.get("/me", headers=bearer(tokens["access_token"]))).json()
        return TestUser(tokens, me)

    return _new_user
