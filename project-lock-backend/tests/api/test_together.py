"""Version 5 "Together": Right now, Our list, wishlists (versions/version5.md)."""

import io
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from PIL import Image
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.together import MOODS
from app.db.models.relationship import RelationshipMember
from app.db.models.together import Plan, Wish
from app.services.photo_store import MemoryPhotoStore
from tests.conftest import FakeExpo, NewUserFn, TestUser, remove_account


async def _lock(client: httpx.AsyncClient, a: TestUser, b: TestUser) -> None:
    token = (await client.post("/invites", headers=a.headers)).json()["token"]
    resp = await client.post(f"/invites/{token}/accept", headers=b.headers)
    assert resp.status_code == 200, resp.text


async def _couple(client: httpx.AsyncClient, new_user: NewUserFn, expo: FakeExpo) -> tuple[TestUser, TestUser]:
    alice, bob = await new_user("Alice"), await new_user("Bob")
    for person in (alice, bob):
        token = f"ExponentPushToken[{person.first_name}]"
        assert (await client.put("/me/push-token", json={"token": token}, headers=person.headers)).status_code == 204
    await _lock(client, alice, bob)
    await expo.clear()
    return alice, bob


async def _me(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any]:
    return (await client.get("/me", headers=user.headers)).json()


def _sent(messages: list[dict[str, Any]]) -> list[tuple[str, str, str]]:
    return [(m["to"], m["title"], m["body"]) for m in messages]


def _jpeg_with_location() -> bytes:
    exif = Image.Exif()
    exif.get_ifd(0x8825).update({1: "N", 2: (37.0, 46.0, 30.0)})
    out = io.BytesIO()
    Image.new("RGB", (300, 300), (0, 200, 0)).save(out, "JPEG", exif=exif)
    return out.getvalue()


# --- Right now ------------------------------------------------------------------------------------


async def test_set_a_status_and_the_partner_sees_it(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    resp = await client.put("/lock/mood", json={"mood": "gaming", "note": "  finally beat level 7 "}, headers=bob.headers)
    assert resp.status_code == 200, resp.text
    assert resp.json()["mood"] == "gaming" and resp.json()["note"] == "finally beat level 7"

    seen = (await _me(client, alice))["lock"]
    assert seen["partner_mood"]["mood"] == "gaming"
    assert seen["partner_mood"]["note"] == "finally beat level 7"
    assert seen["my_mood"] is None
    assert (await _me(client, bob))["lock"]["my_mood"]["mood"] == "gaming"
    assert _sent(await expo.sent()) == [("ExponentPushToken[Alice]", "Bob: 🎮 Gaming", "finally beat level 7")]


async def test_a_status_without_a_note(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, _bob = await _couple(client, new_user, expo)
    await client.put("/lock/mood", json={"mood": "need_a_hug", "note": "   "}, headers=alice.headers)
    assert _sent(await expo.sent()) == [("ExponentPushToken[Bob]", "Alice: 🥺 Need a hug", "Right now")]
    assert (await _me(client, alice))["lock"]["my_mood"]["note"] is None


async def test_only_known_statuses_and_short_notes(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, _ = await _couple(client, new_user, expo)
    assert (await client.put("/lock/mood", json={"mood": "plotting"}, headers=alice.headers)).status_code == 422
    long_note = {"mood": "happy", "note": "x" * 61}
    assert (await client.put("/lock/mood", json=long_note, headers=alice.headers)).status_code == 422
    ok = {"mood": "happy", "note": "x" * 60}
    assert (await client.put("/lock/mood", json=ok, headers=alice.headers)).status_code == 200


def test_every_status_has_an_emoji_and_a_label() -> None:
    from typing import get_args

    from app.core.together import Mood

    assert set(get_args(Mood)) == set(MOODS)
    assert all(emoji and label for emoji, label in MOODS.values())


async def test_notifications_at_most_every_10_minutes(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _couple(client, new_user, expo)
    await client.put("/lock/mood", json={"mood": "coffee"}, headers=bob.headers)
    await client.put("/lock/mood", json={"mood": "working"}, headers=bob.headers)  # 1 minute later: quiet
    assert [m["title"] for m in await expo.sent()] == ["Bob: ☕ Coffee"]
    assert (await _me(client, alice))["lock"]["partner_mood"]["mood"] == "working"  # the screen still updates

    await db.execute(
        update(RelationshipMember)
        .where(RelationshipMember.user_id == bob.id)
        .values(mood_notified_at=datetime.now(UTC) - timedelta(minutes=settings.mood_notify_every_minutes, seconds=1))
    )
    await db.commit()
    await expo.clear()
    await client.put("/lock/mood", json={"mood": "music"}, headers=bob.headers)
    assert [m["title"] for m in await expo.sent()] == ["Bob: 🎧 Music"]


async def test_clearing_is_quiet(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    await client.put("/lock/mood", json={"mood": "sleeping"}, headers=bob.headers)
    await expo.clear()
    assert (await client.delete("/lock/mood", headers=bob.headers)).status_code == 204
    assert (await _me(client, alice))["lock"]["partner_mood"] is None
    assert await expo.sent() == []


async def test_an_old_status_fades(client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    await client.put("/lock/mood", json={"mood": "sleeping"}, headers=bob.headers)
    hours = settings.mood_fades_after_hours
    await db.execute(
        update(RelationshipMember)
        .where(RelationshipMember.user_id == bob.id)
        .values(mood_set_at=datetime.now(UTC) - timedelta(hours=hours) + timedelta(minutes=1))
    )
    await db.commit()
    assert (await _me(client, alice))["lock"]["partner_mood"] is not None  # just under 12 hours: still there
    await db.execute(
        update(RelationshipMember)
        .where(RelationshipMember.user_id == bob.id)
        .values(mood_set_at=datetime.now(UTC) - timedelta(hours=hours, minutes=1))
    )
    await db.commit()
    assert (await _me(client, alice))["lock"]["partner_mood"] is None


async def test_a_new_lock_starts_without_statuses(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    await client.put("/lock/mood", json={"mood": "happy"}, headers=alice.headers)
    await client.post("/lock/end", headers=alice.headers)
    await _lock(client, alice, bob)  # back together: a new lock
    assert (await _me(client, bob))["lock"]["partner_mood"] is None


async def test_no_status_without_a_lock(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    resp = await client.put("/lock/mood", json={"mood": "happy"}, headers=alice.headers)
    assert resp.status_code == 409 and resp.json()["code"] == "NOT_LOCKED"
    assert (await client.delete("/lock/mood", headers=alice.headers)).status_code == 409


# --- Our list -------------------------------------------------------------------------------------


async def _plan(client: httpx.AsyncClient, user: TestUser, title: str, kind: str = "other") -> dict[str, Any]:
    resp = await client.post("/lock/plans", json={"title": title, "kind": kind}, headers=user.headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _plans(client: httpx.AsyncClient, user: TestUser) -> list[dict[str, Any]]:
    resp = await client.get("/lock/plans", headers=user.headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["plans"]


async def test_both_add_plans_and_see_who_added_them(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    picnic = await _plan(client, alice, "  Picnic at the lake ", "outdoors")
    assert picnic["title"] == "Picnic at the lake" and picnic["added_by"] == "me" and picnic["done_at"] is None
    await _plan(client, bob, "Sushi night", "food")

    seen = await _plans(client, bob)
    assert [(p["title"], p["kind"], p["added_by"]) for p in seen] == [
        ("Sushi night", "food", "me"),
        ("Picnic at the lake", "outdoors", "partner"),
    ]
    assert _sent(await expo.sent()) == [
        ("ExponentPushToken[Bob]", "Alice added a plan 📝", "Picnic at the lake"),
        ("ExponentPushToken[Alice]", "Bob added a plan 📝", "Sushi night"),
    ]


async def test_tick_off_together_and_bring_back(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    await _plan(client, alice, "Concert", "event")
    first = await _plan(client, alice, "Picnic")  # the newest
    await expo.clear()

    resp = await client.patch(f"/lock/plans/{first['id']}", json={"done": True}, headers=bob.headers)
    assert resp.status_code == 200
    assert resp.json()["done_by"] == "me" and resp.json()["done_at"] is not None
    # Done plans go to the end ("Done together").
    assert [p["title"] for p in await _plans(client, alice)] == ["Concert", "Picnic"]
    assert (await _plans(client, alice))[1]["done_by"] == "partner"
    assert _sent(await expo.sent()) == [("ExponentPushToken[Alice]", "Bob ticked off a plan 🎉", "Picnic")]

    # Ticking it again changes nothing and notifies nobody.
    await expo.clear()
    again = await client.patch(f"/lock/plans/{first['id']}", json={"done": True}, headers=alice.headers)
    assert again.json()["done_by"] == "partner"
    assert await expo.sent() == []

    back = await client.patch(f"/lock/plans/{first['id']}", json={"done": False}, headers=alice.headers)
    assert back.json()["done_at"] is None and back.json()["done_by"] is None


async def test_edit_and_delete_a_plan(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    plan = await _plan(client, alice, "Movie")
    edited = await client.patch(f"/lock/plans/{plan['id']}", json={"title": "Movie night", "kind": "watch"}, headers=bob.headers)
    assert (edited.json()["title"], edited.json()["kind"]) == ("Movie night", "watch")
    assert edited.json()["added_by"] == "partner"  # still Alice's plan

    assert (await client.patch(f"/lock/plans/{plan['id']}", json={"title": "  "}, headers=bob.headers)).status_code == 422
    assert (await client.delete(f"/lock/plans/{plan['id']}", headers=bob.headers)).status_code == 204
    assert await _plans(client, alice) == []
    gone = await client.delete(f"/lock/plans/{plan['id']}", headers=bob.headers)
    assert gone.status_code == 404 and gone.json()["code"] == "PLAN_NOT_FOUND"


async def test_plan_rules(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch) -> None:
    alice, _ = await _couple(client, new_user, expo)
    for body in ({"title": ""}, {"title": "x" * 81}, {"title": "ok", "kind": "party"}):
        assert (await client.post("/lock/plans", json=body, headers=alice.headers)).status_code == 422
    monkeypatch.setattr(settings, "max_plans", 2)
    await _plan(client, alice, "One")
    await _plan(client, alice, "Two")
    full = await client.post("/lock/plans", json={"title": "Three"}, headers=alice.headers)
    assert full.status_code == 409 and full.json()["code"] == "TOO_MANY_PLANS"


async def test_another_couples_plans_cant_be_touched(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    carol, dan = await new_user("Carol"), await new_user("Dan")
    await _lock(client, carol, dan)
    theirs = await _plan(client, carol, "Secret trip", "trip")

    assert await _plans(client, alice) == []
    for resp in (
        await client.patch(f"/lock/plans/{theirs['id']}", json={"done": True}, headers=alice.headers),
        await client.delete(f"/lock/plans/{theirs['id']}", headers=bob.headers),
    ):
        assert resp.status_code == 404
    assert (await _plans(client, carol))[0]["done_at"] is None


async def test_the_list_belongs_to_the_lock(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    await _plan(client, alice, "Picnic")
    await client.post("/lock/end", headers=bob.headers)

    for resp in (
        await client.get("/lock/plans", headers=alice.headers),
        await client.post("/lock/plans", json={"title": "Too late"}, headers=alice.headers),
    ):
        assert resp.status_code == 409 and resp.json()["code"] == "NOT_LOCKED"
    await _lock(client, alice, bob)  # together again: a fresh, empty list
    assert await _plans(client, alice) == []


async def test_plans_added_by_a_removed_account(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _couple(client, new_user, expo)
    await _plan(client, bob, "Picnic")
    await remove_account(client, bob)  # ends the lock, then removes Bob
    assert (await db.scalar(select(Plan.added_by))) is None  # Alice's lock data keeps it, without a name
    await remove_account(client, alice)
    assert await db.scalar(select(func.count()).select_from(Plan)) == 0


# --- Wishlists ------------------------------------------------------------------------------------


async def _wish(client: httpx.AsyncClient, user: TestUser, **fields: Any) -> dict[str, Any]:
    resp = await client.post("/wishlist", json={"title": "A wish", **fields}, headers=user.headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _mine(client: httpx.AsyncClient, user: TestUser) -> list[dict[str, Any]]:
    return (await client.get("/wishlist", headers=user.headers)).json()["wishes"]


async def _theirs(client: httpx.AsyncClient, user: TestUser) -> list[dict[str, Any]]:
    resp = await client.get("/lock/partner-wishlist", headers=user.headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["wishes"]


async def test_add_wishes_and_the_partner_sees_them(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    lego = await _wish(client, bob, title=" Lego flowers ", link="https://shop.example/lego", price="$25", note="the orchid one")
    assert (lego["title"], lego["link"], lego["price"], lego["note"]) == (
        "Lego flowers",
        "https://shop.example/lego",
        "$25",
        "the orchid one",
    )
    await _wish(client, bob, title="Socks", starred=True)
    await _wish(client, bob, title="Book")

    # Starred first, then newest.
    assert [w["title"] for w in await _theirs(client, alice)] == ["Socks", "Book", "Lego flowers"]
    assert [w["title"] for w in await _mine(client, bob)] == ["Socks", "Book", "Lego flowers"]
    assert _sent(await expo.sent())[0] == ("ExponentPushToken[Alice]", "Bob added a wish 🎁", "Lego flowers")


async def test_ill_get_this_is_a_secret(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    wish = await _wish(client, bob, title="Lego flowers")
    await expo.clear()

    assert (await client.put(f"/lock/partner-wishlist/{wish['id']}/claim", headers=alice.headers)).status_code == 204
    assert (await _theirs(client, alice))[0]["claimed_by_me"] is True
    # Bob's own view says nothing about it, in any field.
    resp = await client.get("/wishlist", headers=bob.headers)
    assert "claim" not in resp.text
    assert await expo.sent() == []  # and nobody is told

    assert (await client.delete(f"/lock/partner-wishlist/{wish['id']}/claim", headers=alice.headers)).status_code == 204
    assert (await _theirs(client, alice))[0]["claimed_by_me"] is False


async def test_claims_are_forgotten_when_the_lock_ends(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    wish = await _wish(client, bob, title="Lego flowers")
    await client.put(f"/lock/partner-wishlist/{wish['id']}/claim", headers=alice.headers)
    await client.post("/lock/end", headers=alice.headers)
    resp = await client.get("/lock/partner-wishlist", headers=alice.headers)
    assert resp.status_code == 409 and resp.json()["code"] == "NOT_LOCKED"

    await _lock(client, alice, bob)
    assert (await _theirs(client, alice))[0]["claimed_by_me"] is False  # the old claim doesn't count
    assert [w["title"] for w in await _mine(client, bob)] == ["Lego flowers"]  # the wish itself stays


async def test_claiming_a_wish_that_is_gone_or_not_the_partners(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn
) -> None:
    alice, bob = await _couple(client, new_user, expo)
    mine = await _wish(client, alice, title="My own")
    gone = await _wish(client, bob, title="Deleted")
    await client.delete(f"/wishlist/{gone['id']}", headers=bob.headers)
    for wish_id in (gone["id"], mine["id"]):
        resp = await client.put(f"/lock/partner-wishlist/{wish_id}/claim", headers=alice.headers)
        assert resp.status_code == 404 and resp.json()["code"] == "WISH_NOT_FOUND"


async def test_edit_star_got_it_and_delete(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice, bob = await _couple(client, new_user, expo)
    wish = await _wish(client, bob, title="Lego", link="https://shop.example/a", price="$25")
    other = await _wish(client, bob, title="Book")

    edited = await client.patch(
        f"/wishlist/{wish['id']}", json={"title": "Lego flowers", "starred": True, "price": None}, headers=bob.headers
    )
    body = edited.json()
    assert (body["title"], body["starred"], body["price"], body["link"]) == ("Lego flowers", True, None, "https://shop.example/a")

    got = await client.patch(f"/wishlist/{wish['id']}", json={"received": True}, headers=bob.headers)
    assert got.json()["received_at"] is not None
    assert [w["title"] for w in await _theirs(client, alice)] == ["Book", "Lego flowers"]  # received go last
    back = await client.patch(f"/wishlist/{wish['id']}", json={"received": False}, headers=bob.headers)
    assert back.json()["received_at"] is None

    # Only the owner can change or delete a wish.
    assert (await client.patch(f"/wishlist/{other['id']}", json={"title": "Mine now"}, headers=alice.headers)).status_code == 404
    assert (await client.delete(f"/wishlist/{other['id']}", headers=alice.headers)).status_code == 404
    assert (await client.delete(f"/wishlist/{other['id']}", headers=bob.headers)).status_code == 204
    assert [w["title"] for w in await _mine(client, bob)] == ["Lego flowers"]


@pytest.mark.parametrize("link", ["javascript:alert(1)", "file:///etc/passwd", "not a link", "https://" + "a" * 500])
async def test_only_web_links(client: httpx.AsyncClient, new_user: NewUserFn, link: str) -> None:
    alice = await new_user("Alice")
    resp = await client.post("/wishlist", json={"title": "x", "link": link}, headers=alice.headers)
    assert resp.status_code == 422


async def test_wish_rules(client: httpx.AsyncClient, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch) -> None:
    alice = await new_user("Alice")
    for body in ({"title": " "}, {"title": "x" * 81}, {"title": "x", "price": "x" * 21}, {"title": "x", "note": "x" * 201}):
        assert (await client.post("/wishlist", json=body, headers=alice.headers)).status_code == 422
    monkeypatch.setattr(settings, "max_wishes", 1)
    await _wish(client, alice)
    full = await client.post("/wishlist", json={"title": "Two"}, headers=alice.headers)
    assert full.status_code == 409 and full.json()["code"] == "TOO_MANY_WISHES"


async def test_your_own_wishlist_works_without_a_lock(client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    await _wish(client, alice, title="Plant")
    assert [w["title"] for w in await _mine(client, alice)] == ["Plant"]
    assert await expo.sent() == []  # nobody to tell
    resp = await client.get("/lock/partner-wishlist", headers=alice.headers)
    assert resp.status_code == 409


async def test_a_wish_photo_is_cleaned_and_visible_to_the_partner(
    client: httpx.AsyncClient, expo: FakeExpo, new_user: NewUserFn, photo_store: MemoryPhotoStore
) -> None:
    alice, bob = await _couple(client, new_user, expo)
    wish = await _wish(client, bob, title="Plant")
    resp = await client.put(
        f"/wishlist/{wish['id']}/photo", content=_jpeg_with_location(), headers={**bob.headers, "Content-Type": "image/jpeg"}
    )
    assert resp.status_code == 200, resp.text
    url = resp.json()["photo_url"]

    seen = (await _theirs(client, alice))[0]["photo_url"]
    assert seen is not None
    image = Image.open(io.BytesIO((await client.get(seen)).content))
    assert len(image.getexif()) == 0  # no location
    assert len(photo_store.files) == 1

    # Replacing deletes the old file; removing deletes the file; deleting the wish deletes its file.
    resp = await client.put(f"/wishlist/{wish['id']}/photo", content=_jpeg_with_location(), headers={**bob.headers, "Content-Type": "image/jpeg"})
    assert resp.json()["photo_url"].split("?")[0] != url.split("?")[0] and len(photo_store.files) == 1
    assert (await client.delete(f"/wishlist/{wish['id']}/photo", headers=bob.headers)).json()["photo_url"] is None
    assert photo_store.files == {}
    await client.put(f"/wishlist/{wish['id']}/photo", content=_jpeg_with_location(), headers={**bob.headers, "Content-Type": "image/jpeg"})
    await client.delete(f"/wishlist/{wish['id']}", headers=bob.headers)
    assert photo_store.files == {}

    # Only the owner can add a photo.
    other = await _wish(client, bob, title="Mug")
    refused = await client.put(f"/wishlist/{other['id']}/photo", content=_jpeg_with_location(), headers={**alice.headers, "Content-Type": "image/jpeg"})
    assert refused.status_code == 404


async def test_wish_photos_have_their_own_hourly_limit(
    client: httpx.AsyncClient, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "wish_photo_uploads_per_hour", 1)
    monkeypatch.setattr(settings, "photo_uploads_per_hour", 1)
    alice = await new_user("Alice")
    wish = await _wish(client, alice)
    headers = {**alice.headers, "Content-Type": "image/jpeg"}
    # A profile photo doesn't use up the wish photo limit...
    assert (await client.put("/me/photo", content=_jpeg_with_location(), headers=headers)).status_code == 200
    assert (await client.put(f"/wishlist/{wish['id']}/photo", content=_jpeg_with_location(), headers=headers)).status_code == 200
    blocked = await client.put(f"/wishlist/{wish['id']}/photo", content=_jpeg_with_location(), headers=headers)
    assert blocked.status_code == 429
    # ...and a wish photo doesn't use up the profile one.
    monkeypatch.setattr(settings, "photo_uploads_per_hour", 2)
    assert (await client.put("/me/photo", content=_jpeg_with_location(), headers=headers)).status_code == 200


async def test_a_removed_account_takes_its_wishes_and_photos(
    client: httpx.AsyncClient, db: AsyncSession, expo: FakeExpo, new_user: NewUserFn, photo_store: MemoryPhotoStore
) -> None:
    alice, bob = await _couple(client, new_user, expo)
    wish = await _wish(client, bob, title="Plant")
    await client.put(f"/wishlist/{wish['id']}/photo", content=_jpeg_with_location(), headers={**bob.headers, "Content-Type": "image/jpeg"})
    await _wish(client, alice, title="Mine")
    await remove_account(client, bob)
    assert [w for (w,) in (await db.execute(select(Wish.title))).all()] == ["Mine"]
    assert photo_store.files == {}


async def test_together_routes_need_a_login(client: httpx.AsyncClient) -> None:
    for method, path in (("PUT", "/lock/mood"), ("GET", "/lock/plans"), ("GET", "/wishlist"), ("GET", "/lock/partner-wishlist")):
        assert (await client.request(method, path)).status_code == 401
