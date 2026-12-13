"""The lock under simultaneous requests: nobody may ever end up in two locks, and nothing may crash
(a deadlock or an unhandled error would surface here as an exception from the app)."""

import asyncio
import random
from typing import Any

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.invite import Invite
from app.db.models.relationship import Relationship, RelationshipMember
from tests.conftest import NewUserFn, TestUser


async def _invite(client: httpx.AsyncClient, user: TestUser) -> str:
    resp = await client.post("/invites", headers=user.headers)
    assert resp.status_code == 201, resp.text
    return resp.json()["token"]


def _accept(client: httpx.AsyncClient, user: TestUser, token: str) -> Any:
    return client.post(f"/invites/{token}/accept", headers=user.headers)


async def _count(db: AsyncSession, model: Any) -> int:
    return await db.scalar(select(func.count()).select_from(model)) or 0


async def _assert_consistent(db: AsyncSession) -> None:
    """The invariants from database.md, checked across every row."""
    db.expire_all()
    # Each active relationship has exactly two active members, and each user at most one active lock.
    active_members = (await db.scalars(select(RelationshipMember).where(RelationshipMember.active))).all()
    users = [m.user_id for m in active_members]
    assert len(users) == len(set(users)), "someone is in two locks"
    per_relationship: dict[Any, int] = {}
    for m in active_members:
        per_relationship[m.relationship_id] = per_relationship.get(m.relationship_id, 0) + 1
    assert all(n == 2 for n in per_relationship.values())
    assert len(per_relationship) == await db.scalar(
        select(func.count()).select_from(Relationship).where(Relationship.status == "active")
    )
    # Every accepted invite points at a lock; a locked person has no open invite.
    accepted = (await db.scalars(select(Invite).where(Invite.status == "accepted"))).all()
    assert all(i.relationship_id in per_relationship for i in accepted)
    assert len(accepted) == len(per_relationship)
    open_from_locked = await db.scalar(
        select(func.count()).select_from(Invite).where(Invite.status == "pending", Invite.sender_id.in_(users))
    )
    assert open_from_locked == 0


async def test_double_tap_accept(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice, bob = await new_user(), await new_user()
    token = await _invite(client, alice)
    responses = await asyncio.gather(*(_accept(client, bob, token) for _ in range(3)))

    assert [r.status_code for r in responses] == [200, 200, 200]
    assert len({r.json()["relationship_id"] for r in responses}) == 1
    assert await _count(db, Relationship) == 1
    await _assert_consistent(db)


async def test_two_people_accept_the_same_link(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice, bob, carol = await new_user(), await new_user(), await new_user()
    token = await _invite(client, alice)
    responses = await asyncio.gather(_accept(client, bob, token), _accept(client, carol, token))

    assert sorted(r.status_code for r in responses) == [200, 409]
    loser = next(r for r in responses if r.status_code == 409)
    assert loser.json()["code"] == "INVITE_CLOSED"
    assert await _count(db, Relationship) == 1
    await _assert_consistent(db)


async def test_both_accept_each_others_invite_at_once(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    """The cross case from version1.md. Without the sorted user locks this is where a deadlock would appear."""
    for _ in range(10):
        alice, bob = await new_user("Alice"), await new_user("Bob")
        alice_token, bob_token = await _invite(client, alice), await _invite(client, bob)
        responses = await asyncio.gather(_accept(client, bob, alice_token), _accept(client, alice, bob_token))

        codes = sorted(r.status_code for r in responses)
        assert codes == [200, 409], [r.text for r in responses]
        loser = next(r for r in responses if r.status_code == 409).json()
        # The loser is told who they are locked with, so the app shows the Locked screen.
        assert loser["code"] == "ALREADY_LOCKED"
        assert loser["details"]["partner"]["id"] in {alice.id, bob.id}
    assert await _count(db, Relationship) == 10
    await _assert_consistent(db)


async def test_new_invite_while_the_old_one_is_accepted(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    for _ in range(10):
        alice, bob = await new_user(), await new_user()
        token = await _invite(client, alice)
        accept, create = await asyncio.gather(
            _accept(client, bob, token), client.post("/invites", headers=alice.headers)
        )
        # Either order is fine, as long as the result is consistent.
        if accept.status_code == 200:
            assert create.status_code == 409 and create.json()["code"] == "ALREADY_LOCKED"
        else:
            assert accept.json()["code"] == "INVITE_CLOSED"
            assert create.status_code == 201
    await _assert_consistent(db)


async def test_accept_while_the_sender_cancels(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    for _ in range(10):
        alice, bob = await new_user(), await new_user()
        token = await _invite(client, alice)
        accept, cancel = await asyncio.gather(
            _accept(client, bob, token), client.post("/invites/current/cancel", headers=alice.headers)
        )
        assert {accept.status_code, cancel.status_code} == {200, 409}
    await _assert_consistent(db)


async def test_many_users_pairing_at_random(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    rng = random.Random(1234)
    users = [await new_user(f"U{i}") for i in range(20)]
    tokens = {u.id: await _invite(client, u) for u in users}

    attempts = []
    for _ in range(60):
        acceptor, sender = rng.sample(users, 2)
        attempts.append(_accept(client, acceptor, tokens[sender.id]))
    responses = await asyncio.gather(*attempts)

    assert all(r.status_code in (200, 409, 410) for r in responses), [r.text for r in responses if r.status_code >= 500]
    assert any(r.status_code == 200 for r in responses)
    await _assert_consistent(db)
