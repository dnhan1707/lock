"""Account deletion racing other actions: the end state is always consistent."""

import asyncio
from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.relationship import RelationshipMember
from app.db.models.user import User
from app.db.session import SessionLocal
from app.services.accounts import purge_due_accounts
from tests.conftest import NewUserFn


async def test_two_clean_ups_at_once_remove_each_account_once(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    """The day-30 clean-up can run from several places at once (two servers): every due account is removed
    exactly once, and nothing crashes."""
    people = [await new_user() for _ in range(4)]
    for person in people:
        assert (await client.post("/me/deletion", headers=person.headers)).status_code == 200
    await db.execute(update(User).values(delete_after=datetime.now(UTC) - timedelta(seconds=1)))
    await db.commit()

    async def clean_up() -> int:
        async with SessionLocal() as session:
            return await purge_due_accounts(session)

    removed = await asyncio.gather(clean_up(), clean_up(), clean_up())
    assert sum(removed) == 4
    assert await db.scalar(select(func.count()).select_from(User)) == 0


async def test_scheduling_deletion_while_an_invite_is_accepted(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    """Alice schedules deletion at the moment Bob accepts her invite. Either the invite was cancelled first,
    or the lock was made first and then ended by the deletion. Never: Alice locked with deletion pending."""
    for _ in range(5):
        alice, bob = await new_user("Alice"), await new_user("Bob")
        token = (await client.post("/invites", headers=alice.headers)).json()["token"]

        schedule, accept = await asyncio.gather(
            client.post("/me/deletion", headers=alice.headers),
            client.post(f"/invites/{token}/accept", headers=bob.headers),
        )
        assert schedule.status_code == 200
        assert accept.status_code in (200, 409)

        active = await db.scalar(
            select(func.count())
            .select_from(RelationshipMember)
            .where(RelationshipMember.user_id.in_([alice.id, bob.id]), RelationshipMember.active)
        )
        assert active == 0
        if accept.status_code == 200:
            notice = (await client.get("/me", headers=bob.headers)).json()["lock_ended_notice"]
            assert notice["ended_by"] == "partner"
        else:
            assert accept.json()["code"] == "INVITE_CLOSED"
