"""Breakups fired at the same moment (versions/version2.md, "Breakup timing"): exactly one breakup happens."""

import asyncio

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.relationship import Relationship, RelationshipMember
from tests.conftest import NewUserFn, TestUser


async def _couple(client: httpx.AsyncClient, new_user: NewUserFn) -> tuple[TestUser, TestUser, str]:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    token = (await client.post("/invites", headers=alice.headers)).json()["token"]
    resp = await client.post(f"/invites/{token}/accept", headers=bob.headers)
    assert resp.status_code == 200
    return alice, bob, resp.json()["relationship_id"]


async def _assert_ended_once(db: AsyncSession, relationship_id: str) -> Relationship:
    db.expire_all()
    rel = await db.get(Relationship, relationship_id)
    assert rel is not None and rel.status == "ended"
    active = await db.scalar(
        select(func.count())
        .select_from(RelationshipMember)
        .where(RelationshipMember.relationship_id == rel.id, RelationshipMember.active)
    )
    assert active == 0
    return rel


async def test_both_end_alone_at_once(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    for _ in range(5):
        alice, bob, rel_id = await _couple(client, new_user)

        responses = await asyncio.gather(
            client.post("/lock/end", headers=alice.headers), client.post("/lock/end", headers=bob.headers)
        )
        assert sorted(r.status_code for r in responses) == [200, 409]
        loser = next(r for r in responses if r.status_code == 409)
        assert loser.json()["code"] == "NOT_LOCKED"

        rel = await _assert_ended_once(db, rel_id)
        winner = alice if responses[0].status_code == 200 else bob
        assert str(rel.ended_by) == winner.id
        # The loser did not end it, so they still get told who did.
        loser_user = bob if winner is alice else alice
        notice = (await client.get("/me", headers=loser_user.headers)).json()["lock_ended_notice"]
        assert notice["ended_by"] == "partner"


async def test_agree_and_end_alone_at_once(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice, bob, rel_id = await _couple(client, new_user)
    token = (await client.post("/lock/breakup-requests", headers=alice.headers)).json()["token"]

    agree, end = await asyncio.gather(
        client.post(f"/breakups/{token}/agree", headers=bob.headers),
        client.post("/lock/end", headers=alice.headers),
    )
    assert sorted([agree.status_code, end.status_code]) == [200, 409]
    rel = await _assert_ended_once(db, rel_id)
    assert rel.end_reason == ("together" if agree.status_code == 200 else "solo")
