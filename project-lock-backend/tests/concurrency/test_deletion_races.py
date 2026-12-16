"""Account deletion racing other actions: the end state is always consistent."""

import asyncio

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.relationship import RelationshipMember
from app.db.models.user import User
from tests.conftest import NewUserFn


async def test_remove_now_twice_at_once(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice = await new_user()
    responses = await asyncio.gather(*(client.delete("/me", headers=alice.headers) for _ in range(3)))
    # The first removes the account. The others either see it gone (401) or find nothing left to do (204).
    assert all(r.status_code in (204, 401) for r in responses)
    assert any(r.status_code == 204 for r in responses)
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
