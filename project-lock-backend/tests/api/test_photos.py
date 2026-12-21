"""Version 4 part 3: profile photos and the partner photo (versions/version4.md, "Part 3: Partner photo")."""

import io
import re
import time
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pillow_heif
import pytest
from PIL import Image
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.photo import PhotoReport, PhotoUpload
from app.db.models.user import User
from app.services import photos
from app.services.photo_store import MemoryPhotoStore
from tests.conftest import NewUserFn, TestUser, remove_account

# new_user numbers: the first user gets +1 415 555 0100, the next 0101, and so on.
FIRST, SECOND = "+1 415 555 0100", "+1 415 555 0101"

GPS_IFD = 0x8825
MAKE = 0x010F


def picture(width: int = 200, height: int = 100, fmt: str = "JPEG", exif: Image.Exif | None = None, mode: str = "RGB") -> bytes:
    image = Image.new(mode, (width, height), (0, 0, 0, 0) if mode == "RGBA" else (255, 0, 0))
    out = io.BytesIO()
    kwargs: dict[str, Any] = {"exif": exif} if exif is not None else {}
    image.save(out, fmt, **kwargs)
    return out.getvalue()


def exif_with_location(orientation: int | None = None) -> Image.Exif:
    exif = Image.Exif()
    exif[MAKE] = "SpyPhone"
    if orientation is not None:
        exif[0x0112] = orientation
    exif.get_ifd(GPS_IFD).update({1: "N", 2: (37.0, 46.0, 30.0), 3: "W", 4: (122.0, 25.0, 10.0)})
    return exif


async def _upload(client: httpx.AsyncClient, user: TestUser, data: bytes, content_type: str = "image/jpeg") -> httpx.Response:
    return await client.put("/me/photo", content=data, headers={**user.headers, "Content-Type": content_type})


async def _uploaded(client: httpx.AsyncClient, user: TestUser, data: bytes | None = None) -> str:
    resp = await _upload(client, user, data or picture())
    assert resp.status_code == 200, resp.text
    return resp.json()["photo_url"]


def _key(url: str | None) -> str:
    assert url is not None
    match = re.match(r"^/photos/([A-Za-z0-9_-]{24}\.jpg)\?expires=\d+&sig=[A-Za-z0-9_-]+$", url)
    assert match, url
    return match.group(1)


async def _image(client: httpx.AsyncClient, url: str) -> Image.Image:
    resp = await client.get(url)  # no login: an image view can't send one
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"] == "image/jpeg"
    image = Image.open(io.BytesIO(resp.content))
    image.load()
    return image


async def _me(client: httpx.AsyncClient, user: TestUser) -> dict[str, Any]:
    return (await client.get("/me", headers=user.headers)).json()


async def _lookup(client: httpx.AsyncClient, user: TestUser, phone: str) -> dict[str, Any]:
    resp = await client.get("/users/lookup", params={"phone": phone}, headers=user.headers)
    assert resp.status_code == 200, resp.text
    profile = resp.json()["profile"]
    assert profile is not None
    return profile


async def _lock(client: httpx.AsyncClient, a: TestUser, b: TestUser) -> None:
    token = (await client.post("/invites", headers=a.headers)).json()["token"]
    resp = await client.post(f"/invites/{token}/accept", headers=b.headers)
    assert resp.status_code == 200, resp.text


async def _share(client: httpx.AsyncClient, user: TestUser, share: bool) -> None:
    resp = await client.put("/me/photo-sharing", json={"share": share}, headers=user.headers)
    assert resp.status_code == 204, resp.text


# --- Your photo -----------------------------------------------------------------------------------


async def test_upload_and_see_my_photo(client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore) -> None:
    alice = await new_user("Alice")
    assert (await _me(client, alice))["photo_url"] is None  # initials until there is a photo

    url = await _uploaded(client, alice, picture(2000, 1000))
    key = _key(url)
    assert list(photo_store.files) == [key]
    assert _key((await _me(client, alice))["photo_url"]) == key

    image = await _image(client, url)
    assert image.format == "JPEG"
    assert image.size == (settings.photo_max_side, settings.photo_max_side // 2)  # shrunk, same shape


async def test_hidden_data_and_location_are_removed(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    original = picture(exif=exif_with_location())
    assert Image.open(io.BytesIO(original)).getexif().get_ifd(GPS_IFD)  # the test photo really has a location

    image = await _image(client, await _uploaded(client, alice, original))
    assert len(image.getexif()) == 0
    assert "exif" not in image.info


async def test_a_sideways_phone_photo_is_turned_upright(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    """Phones save the "rotate me" hint in the hidden data. It is applied before the hidden data goes."""
    alice = await new_user("Alice")
    image = await _image(client, await _uploaded(client, alice, picture(200, 100, exif=exif_with_location(orientation=6))))
    assert image.size == (100, 200)


async def test_png_and_iphone_photos_are_accepted(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    png = await _image(client, await _uploaded(client, alice, picture(fmt="PNG", mode="RGBA")))
    assert png.mode == "RGB" and min(png.getpixel((0, 0))) > 240  # see-through parts become white, not black

    heic = io.BytesIO()
    Image.new("RGB", (120, 80), (0, 0, 255)).save(heic, "HEIF")
    assert pillow_heif.is_supported(heic.getvalue())
    image = await _image(client, await _uploaded(client, alice, heic.getvalue()))
    assert image.format == "JPEG" and image.size == (120, 80)


@pytest.mark.parametrize(
    "data",
    [
        b"definitely not a picture",
        picture(fmt="GIF"),
        picture()[:200],  # cut off half way
        b"",
    ],
    ids=["text", "gif", "truncated", "empty"],
)
async def test_files_that_are_not_photos_are_refused(
    client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore, data: bytes
) -> None:
    alice = await new_user("Alice")
    resp = await _upload(client, alice, data)
    assert resp.status_code == 422
    assert resp.json()["code"] == "INVALID_PHOTO"
    assert photo_store.files == {}
    assert (await _me(client, alice))["photo_url"] is None


async def test_too_big_is_refused(
    client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice = await new_user("Alice")
    data = picture(400, 400)
    monkeypatch.setattr(settings, "photo_max_bytes", len(data) - 1)
    resp = await _upload(client, alice, data)
    assert resp.status_code == 413
    assert resp.json()["code"] == "PHOTO_TOO_BIG"
    assert photo_store.files == {}

    monkeypatch.setattr(settings, "photo_max_bytes", len(data))  # exactly the limit is fine
    assert (await _upload(client, alice, data)).status_code == 200


async def test_too_big_is_refused_even_without_a_declared_size(
    client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sent in pieces with no Content-Length: the server stops reading as soon as it passes the limit."""
    alice = await new_user("Alice")
    data = picture(400, 400)
    monkeypatch.setattr(settings, "photo_max_bytes", len(data) - 1)

    async def pieces() -> Any:
        for start in range(0, len(data), 1000):
            yield data[start : start + 1000]

    resp = await client.put("/me/photo", content=pieces(), headers={**alice.headers, "Content-Type": "image/jpeg"})
    assert resp.status_code == 413
    assert photo_store.files == {}


async def test_a_huge_image_in_a_small_file_is_refused(
    client: httpx.AsyncClient, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A "decompression bomb": a few KB that would unpack into an enormous image."""
    alice = await new_user("Alice")
    monkeypatch.setattr(photos, "MAX_PIXELS", 100 * 100)
    resp = await _upload(client, alice, picture(200, 200))
    assert resp.status_code == 422 and resp.json()["code"] == "INVALID_PHOTO"


async def test_changing_my_photo_deletes_the_old_file(
    client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore
) -> None:
    alice = await new_user("Alice")
    first = _key(await _uploaded(client, alice))
    second = _key(await _uploaded(client, alice))
    assert first != second
    assert list(photo_store.files) == [second]


async def test_removing_my_photo(client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore) -> None:
    alice = await new_user("Alice")
    url = await _uploaded(client, alice)
    assert (await client.delete("/me/photo", headers=alice.headers)).status_code == 204
    assert photo_store.files == {}
    assert (await _me(client, alice))["photo_url"] is None
    assert (await client.get(url)).status_code == 404  # the old link shows nothing
    assert (await client.delete("/me/photo", headers=alice.headers)).status_code == 204  # again: fine


async def test_at_most_n_uploads_per_hour(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "photo_uploads_per_hour", 2)
    alice, bob = await new_user("Alice"), await new_user("Bob")
    await _uploaded(client, alice)
    kept = await _uploaded(client, alice)
    blocked = await _upload(client, alice, picture())
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "TOO_MANY_PHOTO_UPLOADS"
    assert _key((await _me(client, alice))["photo_url"]) == _key(kept)  # the refused one changed nothing
    await _uploaded(client, bob)  # someone else isn't affected

    await db.execute(update(PhotoUpload).values(created_at=PhotoUpload.created_at - timedelta(hours=1, seconds=1)))
    await db.commit()
    await _uploaded(client, alice)  # an hour later


async def test_photo_routes_need_a_verified_login(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    assert (await client.put("/me/photo", content=picture())).status_code == 401
    alice = await new_user("Alice")
    await db.execute(update(User).where(User.id == alice.id).values(phone_verified_at=None))
    await db.commit()
    for resp in (
        await _upload(client, alice, picture()),
        await client.delete("/me/photo", headers=alice.headers),
        await client.put("/me/photo-sharing", json={"share": False}, headers=alice.headers),
    ):
        assert resp.status_code == 403 and resp.json()["code"] == "PHONE_NOT_VERIFIED"


# --- Whose face is shown --------------------------------------------------------------------------


async def test_single_shows_my_own_photo(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, viewer = await new_user("Alice"), await new_user("Dan")
    mine = _key(await _uploaded(client, alice))
    profile = await _lookup(client, viewer, FIRST)
    assert _key(profile["photo_url"]) == mine
    assert profile["photo_is_own"] is True


async def test_single_without_a_photo_shows_initials(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    _alice, viewer = await new_user("Alice"), await new_user("Dan")
    profile = await _lookup(client, viewer, FIRST)
    assert profile["photo_url"] is None and profile["photo_is_own"] is False


async def test_locked_shows_the_partners_face(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, viewer = await new_user("Alice"), await new_user("Bob"), await new_user("Dan")
    alices = _key(await _uploaded(client, alice))
    bobs = _key(await _uploaded(client, bob))
    await _lock(client, alice, bob)

    # Anyone looking Alice up sees Bob's face, and the other way round. Still no names.
    resp = await client.get("/users/lookup", params={"phone": FIRST}, headers=viewer.headers)
    profile = resp.json()["profile"]
    assert _key(profile["photo_url"]) == bobs and profile["photo_is_own"] is False
    assert "Bob" not in resp.text and bob.id not in resp.text
    assert _key((await _lookup(client, viewer, SECOND))["photo_url"]) == alices

    # Each of them sees the partner's face on their own home and profile; their own photo is still theirs.
    alice_me = await _me(client, alice)
    assert _key(alice_me["lock"]["partner"]["photo_url"]) == bobs
    assert _key(alice_me["photo_url"]) == alices
    # "See what others see" matches.
    own = await _lookup(client, alice, FIRST)
    assert own["is_me"] and _key(own["photo_url"]) == bobs


async def test_locked_with_a_partner_who_has_no_photo(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    """My own face is not shown while locked: a heart instead (the app), never my photo."""
    alice, bob, viewer = await new_user("Alice"), await new_user("Bob"), await new_user("Dan")
    await _uploaded(client, alice)
    await _lock(client, alice, bob)
    profile = await _lookup(client, viewer, FIRST)
    assert profile["photo_url"] is None and profile["photo_is_own"] is False
    assert (await _me(client, alice))["lock"]["partner"]["photo_url"] is None


async def test_a_partner_who_doesnt_share_shows_no_face(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, bob, viewer = await new_user("Alice"), await new_user("Bob"), await new_user("Dan")
    await _uploaded(client, bob)
    await _lock(client, alice, bob)
    assert (await _me(client, bob))["share_photo"] is True  # on by default

    await _share(client, bob, False)  # in the middle of the lock: works at once
    assert (await _me(client, bob))["share_photo"] is False
    assert (await _lookup(client, viewer, FIRST))["photo_url"] is None
    assert (await _me(client, alice))["lock"]["partner"]["photo_url"] is None
    # Bob's own photo is still his: single people and Bob's own profile are not affected.
    assert (await _me(client, bob))["photo_url"] is not None

    await _share(client, bob, True)
    assert (await _lookup(client, viewer, FIRST))["photo_url"] is not None


async def test_changing_my_photo_while_locked_updates_my_partners_profile(
    client: httpx.AsyncClient, new_user: NewUserFn
) -> None:
    alice, bob, viewer = await new_user("Alice"), await new_user("Bob"), await new_user("Dan")
    await _uploaded(client, bob)
    await _lock(client, alice, bob)
    newer = _key(await _uploaded(client, bob))
    assert _key((await _lookup(client, viewer, FIRST))["photo_url"]) == newer


@pytest.mark.parametrize("how", ["alone", "together"])
async def test_photos_switch_back_when_the_lock_ends(client: httpx.AsyncClient, new_user: NewUserFn, how: str) -> None:
    alice, bob, viewer = await new_user("Alice"), await new_user("Bob"), await new_user("Dan")
    alices = _key(await _uploaded(client, alice))
    bobs = _key(await _uploaded(client, bob))
    await _lock(client, alice, bob)

    if how == "alone":
        assert (await client.post("/lock/end", headers=alice.headers)).status_code == 200
    else:
        token = (await client.post("/lock/breakup-requests", headers=alice.headers)).json()["token"]
        assert (await client.post(f"/breakups/{token}/agree", headers=bob.headers)).status_code == 200

    alice_profile = await _lookup(client, viewer, FIRST)
    assert _key(alice_profile["photo_url"]) == alices and alice_profile["photo_is_own"] is True
    assert _key((await _lookup(client, viewer, SECOND))["photo_url"]) == bobs
    assert (await _me(client, alice))["lock"] is None


async def test_a_removed_partner_takes_their_photo_with_them(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn, photo_store: MemoryPhotoStore
) -> None:
    alice, bob, viewer = await new_user("Alice"), await new_user("Bob"), await new_user("Dan")
    alices = _key(await _uploaded(client, alice))
    bobs_url = await _uploaded(client, bob)
    await client.post("/photos/{}/reports".format(_key(bobs_url)), json={"reason": "other"}, headers=alice.headers)
    await _lock(client, alice, bob)

    await remove_account(client, bob)

    assert list(photo_store.files) == [alices]  # Bob's file is gone
    assert (await client.get(bobs_url)).status_code == 404
    assert _key((await _lookup(client, viewer, FIRST))["photo_url"]) == alices
    assert await db.scalar(select(func.count()).select_from(PhotoReport)) == 0
    assert await db.scalar(select(func.count()).select_from(PhotoUpload).where(PhotoUpload.user_id != alice.id)) == 0


async def test_deletion_pending_still_shows_the_photo(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, viewer = await new_user("Alice"), await new_user("Dan")
    mine = _key(await _uploaded(client, alice))
    await client.post("/me/deletion", headers=alice.headers)
    profile = await _lookup(client, viewer, FIRST)
    assert profile["leaving"] is True and _key(profile["photo_url"]) == mine


# --- Links ----------------------------------------------------------------------------------------


async def test_a_link_only_works_as_given(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    url = await _uploaded(client, alice)
    key = _key(url)
    expires = int(re.search(r"expires=(\d+)", url).group(1))  # type: ignore[union-attr]
    sig = re.search(r"sig=([^&]+)", url).group(1)  # type: ignore[union-attr]

    assert (await client.get(url)).status_code == 200
    # Without a signature, a changed date or a wrong signature: nothing.
    assert (await client.get(f"/photos/{key}")).status_code == 422
    assert (await client.get(f"/photos/{key}?expires={expires + 300}&sig={sig}")).status_code == 404
    assert (await client.get(f"/photos/{key}?expires={expires}&sig={'A' * len(sig)}")).status_code == 404
    # A made-up name never reaches the storage.
    assert (await client.get(f"/photos/..%2Fsecrets?expires={expires}&sig={sig}")).status_code in (404, 422)


async def test_a_link_expires(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    key = _key(await _uploaded(client, alice))
    old = photos.link(key, now=time.time() - settings.photo_link_seconds - photos.LINK_STEP_SECONDS - 1)
    resp = await client.get(old)
    assert resp.status_code == 410
    assert resp.json()["code"] == "PHOTO_LINK_EXPIRED"
    # Asking for the profile again gives a fresh link that works.
    assert (await client.get((await _me(client, alice))["photo_url"])).status_code == 200


def test_links_last_at_least_the_set_time_and_are_reused_for_a_while() -> None:
    now = 1_800_000_000.0
    url = photos.link("a" * 20 + ".jpg", now=now)
    expires = int(re.search(r"expires=(\d+)", url).group(1))  # type: ignore[union-attr]
    assert now + settings.photo_link_seconds <= expires <= now + settings.photo_link_seconds + photos.LINK_STEP_SECONDS
    assert photos.link("a" * 20 + ".jpg", now=now + 1) == url  # same link a second later: the image stays cached


async def test_the_photo_response_is_private_and_not_sniffed(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    resp = await client.get(await _uploaded(client, alice))
    assert resp.headers["cache-control"].startswith("private")
    assert resp.headers["x-content-type-options"] == "nosniff"


# --- Reports --------------------------------------------------------------------------------------


async def test_report_a_photo_once(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice, viewer = await new_user("Alice"), await new_user("Dan")
    url = (await _lookup(client, viewer, FIRST))["photo_url"]
    assert url is None
    key = _key(await _uploaded(client, alice))

    for _ in range(2):
        resp = await client.post(f"/photos/{key}/reports", json={"reason": "nudity"}, headers=viewer.headers)
        assert resp.status_code == 204
    reports = (await db.scalars(select(PhotoReport))).all()
    assert len(reports) == 1  # twice counts once
    assert (str(reports[0].owner_id), reports[0].reason) == (alice.id, "nudity")
    assert (await client.get((await _me(client, alice))["photo_url"])).status_code == 200  # the photo stays up


async def test_report_mistakes(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice, viewer = await new_user("Alice"), await new_user("Dan")
    key = _key(await _uploaded(client, alice))
    own = await client.post(f"/photos/{key}/reports", json={"reason": "other"}, headers=alice.headers)
    assert own.status_code == 409 and own.json()["code"] == "OWN_PHOTO"
    unknown = await client.post(f"/photos/{'b' * 24}.jpg/reports", json={"reason": "other"}, headers=viewer.headers)
    assert unknown.status_code == 404 and unknown.json()["code"] == "PHOTO_NOT_FOUND"
    bad = await client.post(f"/photos/{key}/reports", json={"reason": "ugly"}, headers=viewer.headers)
    assert bad.status_code == 422
    assert (await client.post(f"/photos/{key}/reports", json={"reason": "other"})).status_code == 401


# --- Clean-up -------------------------------------------------------------------------------------


async def test_old_upload_records_are_forgotten(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    await _uploaded(client, alice)
    await _uploaded(client, alice)
    oldest = select(PhotoUpload.id).order_by(PhotoUpload.created_at).limit(1).scalar_subquery()
    await db.execute(update(PhotoUpload).where(PhotoUpload.id == oldest).values(created_at=datetime.now(UTC) - timedelta(days=2)))
    await db.commit()
    await photos.forget_old_uploads(db)
    assert await db.scalar(select(func.count()).select_from(PhotoUpload)) == 1


# --- Stored in S3 (PHOTO_STORE=s3) ----------------------------------------------------------------


async def test_photos_work_end_to_end_with_s3(
    client: httpx.AsyncClient, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    import boto3
    from moto import mock_aws

    from app.services.photo_store import S3PhotoStore

    with mock_aws():
        s3 = boto3.client("s3", region_name="us-east-1", aws_access_key_id="testing", aws_secret_access_key="testing")
        s3.create_bucket(Bucket="lock-test")
        store = S3PhotoStore("lock-test", "us-east-1", "photos/", access_key_id="testing", secret_access_key="testing")
        monkeypatch.setattr(photos, "store", store)

        alice = await new_user("Alice")
        headers = {**alice.headers, "Content-Type": "image/jpeg"}
        first = (await client.put("/me/photo", content=picture(), headers=headers)).json()["photo_url"]
        assert [o["Key"] for o in s3.list_objects_v2(Bucket="lock-test")["Contents"]] == [f"photos/{_key(first)}"]

        resp = await client.get(first)
        assert resp.status_code == 200
        assert Image.open(io.BytesIO(resp.content)).format == "JPEG"

        # A new photo replaces the old object; removing it leaves the bucket empty.
        second = (await client.put("/me/photo", content=picture(300, 300), headers=headers)).json()["photo_url"]
        assert [o["Key"] for o in s3.list_objects_v2(Bucket="lock-test")["Contents"]] == [f"photos/{_key(second)}"]
        assert (await client.delete("/me/photo", headers=alice.headers)).status_code == 204
        assert s3.list_objects_v2(Bucket="lock-test").get("KeyCount") == 0
        assert (await client.get(second)).status_code == 404

