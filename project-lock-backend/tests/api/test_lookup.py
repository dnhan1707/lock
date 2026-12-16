"""Looking someone up by phone number (Version 3)."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.phone_lookup import PhoneLookup
from app.db.models.relationship import Relationship
from app.db.models.user import User
from app.services.lookup import forget_old_lookups
from tests.conftest import NewUserFn, TestUser, remove_account

# new_user numbers: the first user gets +1 415 555 0100, the next 0101, and so on.
FIRST, SECOND, THIRD = "+1 415 555 0100", "+1 415 555 0101", "+1 415 555 0102"


async def _lookup(client: httpx.AsyncClient, user: TestUser, phone: str) -> httpx.Response:
    return await client.get("/users/lookup", params={"phone": phone}, headers=user.headers)


async def _profile(client: httpx.AsyncClient, user: TestUser, phone: str) -> dict[str, Any] | None:
    resp = await _lookup(client, user, phone)
    assert resp.status_code == 200, resp.text
    return resp.json()["profile"]


async def _lock(client: httpx.AsyncClient, a: TestUser, b: TestUser) -> str:
    token = (await client.post("/invites", headers=a.headers)).json()["token"]
    resp = await client.post(f"/invites/{token}/accept", headers=b.headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["relationship_id"]


async def _set_dates(db: AsyncSession, rel_id: str, locked_days_ago: float, ended_days_ago: float | None) -> None:
    now = datetime.now(UTC)
    values: dict[str, Any] = {"locked_at": now - timedelta(days=locked_days_ago)}
    if ended_days_ago is not None:
        values["ended_at"] = now - timedelta(days=ended_days_ago)
    await db.execute(update(Relationship).where(Relationship.id == rel_id).values(**values))
    await db.commit()


async def test_no_account_with_this_number(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    assert await _profile(client, alice, "+1 415 555 0199") is None


async def test_single_person_shows_only_the_public_part(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    resp = await _lookup(client, alice, "(415) 555-0101")  # any format
    profile = resp.json()["profile"]
    joined_at = profile.pop("joined_at")
    assert profile == {
        "first_name": "Bob",
        "last_name": "A",
        "status": "single",
        "locked_since": None,
        "past_locks": [],
        "is_me": False,
        "leaving": False,
        "photo_url": None,
        "photo_is_own": False,
    }
    assert abs(datetime.now(UTC) - datetime.fromisoformat(joined_at)) < timedelta(minutes=1)
    assert "+1415" not in resp.text and bob.id not in resp.text  # no phone, no id


async def test_locked_person_and_their_past_without_names_or_dates(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob, carol = await new_user("Alice"), await new_user("Bob"), await new_user("Carol")
    first = await _lock(client, alice, bob)
    await client.post("/lock/end", headers=bob.headers)  # Bob ends it
    await _set_dates(db, first, locked_days_ago=100, ended_days_ago=70)
    second = await _lock(client, alice, carol)
    await client.post("/lock/end", headers=alice.headers)
    await _set_dates(db, second, locked_days_ago=60, ended_days_ago=59.5)  # half a day
    current = await _lock(client, alice, bob)  # back with Bob
    await _set_dates(db, current, locked_days_ago=12, ended_days_ago=None)

    viewer = await new_user("Dan")
    resp = await _lookup(client, viewer, FIRST)
    profile = resp.json()["profile"]
    assert profile["status"] == "locked"
    assert profile["locked_since"] is not None
    assert profile["past_locks"] == [{"lasted_days": 0}, {"lasted_days": 30}]  # newest first
    # Nothing about the partners, who ended it, or when past locks were.
    for secret in ("Bob", "Carol", "ended_by", "partner", "ended_at", bob.id, carol.id, first, second, current):
        assert secret not in resp.text


async def test_own_number_shows_what_others_see(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    profile = await _profile(client, alice, FIRST)
    assert profile is not None and profile["is_me"] is True


async def test_invalid_number(client: httpx.AsyncClient, new_user: NewUserFn, db: AsyncSession) -> None:
    alice = await new_user("Alice")
    resp = await _lookup(client, alice, "12345")
    assert resp.status_code == 422 and resp.json()["code"] == "INVALID_PHONE"
    assert await db.scalar(select(func.count()).select_from(PhoneLookup)) == 0  # doesn't use up a search


async def test_hourly_limit(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "lookups_per_hour", 3)
    alice, bob = await new_user("Alice"), await new_user("Bob")
    for _ in range(3):
        assert (await _lookup(client, alice, SECOND)).status_code == 200
    blocked = await _lookup(client, alice, SECOND)
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "TOO_MANY_LOOKUPS"
    assert 3500 < blocked.json()["details"]["retry_after"] <= 3601
    # Someone else isn't affected.
    assert (await _lookup(client, bob, FIRST)).status_code == 200
    # An hour later Alice can search again.
    await db.execute(
        update(PhoneLookup).values(created_at=PhoneLookup.created_at - timedelta(hours=1, seconds=1))
    )
    await db.commit()
    assert (await _lookup(client, alice, SECOND)).status_code == 200


async def test_unverified_people_cannot_search_but_can_be_found(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await db.execute(update(User).where(User.id == bob.id).values(phone_verified_at=None))
    await db.commit()
    resp = await _lookup(client, bob, FIRST)
    assert resp.status_code == 403 and resp.json()["code"] == "PHONE_NOT_VERIFIED"
    assert await _profile(client, alice, SECOND) is not None


async def test_joined_is_when_the_account_was_made(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    made = datetime(2026, 3, 9, 14, 30, tzinfo=UTC)
    await db.execute(update(User).where(User.id == bob.id).values(created_at=made))
    await db.commit()
    profile = await _profile(client, alice, SECOND)
    assert profile is not None
    assert datetime.fromisoformat(profile["joined_at"]) == made


async def test_leaving_while_deletion_is_pending(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    """Version 4: "Leaving Lock" shows while the account is being deleted, and goes away when it's cancelled.
    The join date never changes."""
    alice, bob = await new_user("Alice"), await new_user("Bob")
    before = await _profile(client, alice, SECOND)
    assert before is not None and before["leaving"] is False

    await client.post("/me/deletion", headers=bob.headers)
    during = await _profile(client, alice, SECOND)
    assert during is not None and during["leaving"] is True
    assert set(during) == set(before)  # no deletion date given out
    mine = await _profile(client, bob, SECOND)
    assert mine is not None and mine["is_me"] and mine["leaving"] is True  # "See what others see"

    await client.delete("/me/deletion", headers=bob.headers)
    after = await _profile(client, alice, SECOND)
    assert after is not None and after["leaving"] is False
    assert after["joined_at"] == before["joined_at"]


async def test_deletion_pending_is_found_removed_is_not(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, carol = await new_user("Alice"), await new_user("Bob"), await new_user("Carol")
    await client.post("/me/deletion", headers=bob.headers)
    assert await _profile(client, alice, SECOND) is not None
    await remove_account(client, carol)
    assert await _profile(client, alice, THIRD) is None


async def test_locks_with_deleted_accounts_still_count(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice, bob, viewer = await new_user("Alice"), await new_user("Bob"), await new_user("Dan")
    rel = await _lock(client, alice, bob)
    await _set_dates(db, rel, locked_days_ago=20, ended_days_ago=None)
    await remove_account(client, bob)  # ends the lock, then removes Bob
    profile = await _profile(client, viewer, FIRST)
    assert profile is not None
    assert profile["status"] == "single"
    assert [p["lasted_days"] for p in profile["past_locks"]] == [20]


async def test_removing_a_searcher_removes_their_search_records(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user("Alice")
    await _lookup(client, alice, SECOND)
    await remove_account(client, alice)
    assert await db.scalar(select(func.count()).select_from(PhoneLookup)) == 0


async def test_old_search_records_are_forgotten(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user("Alice")
    await _lookup(client, alice, SECOND)
    await _lookup(client, alice, SECOND)
    await db.execute(
        update(PhoneLookup).where(PhoneLookup.id == select(PhoneLookup.id).limit(1).scalar_subquery()).values(
            created_at=datetime.now(UTC) - timedelta(days=2)
        )
    )
    await db.commit()
    await forget_old_lookups(db)
    assert await db.scalar(select(func.count()).select_from(PhoneLookup)) == 1
