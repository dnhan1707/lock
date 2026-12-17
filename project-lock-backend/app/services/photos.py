"""Profile photos and the partner photo (versions/version4.md part 3).

- Upload: the photo is checked, shrunk to at most `photo_max_side` pixels, turned the right way up, and
  saved again as JPEG. Saving it again drops every piece of hidden data (EXIF), including the GPS location.
- Whose face: single -> your own photo. Locked -> your partner's photo, if they share it (`share_photo`).
- Links: a photo is only reachable through a signed link that stops working after a few minutes.
  The key alone is not enough, and no link is permanent.
- Reports are saved for review; the photo stays up.
"""

import asyncio
import base64
import hashlib
import hmac
import io
import logging
import secrets
import time
import uuid
import warnings
from datetime import UTC, datetime, timedelta

import pillow_heif
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import AppError
from app.db.models.photo import PhotoReport, PhotoUpload
from app.db.models.user import User
from app.services.locks import lock_users
from app.services.photo_store import PhotoStore, make_store

log = logging.getLogger(__name__)

pillow_heif.register_heif_opener()  # iPhone photos (HEIC)

# Replaceable: tests swap in a MemoryPhotoStore.
store: PhotoStore = make_store(settings)

FORMATS = ("JPEG", "PNG", "HEIF")
MAX_PIXELS = 50_000_000  # refuse "decompression bombs": tiny files that unpack into huge images
LINK_STEP_SECONDS = 300


# --- Checking and cleaning an upload --------------------------------------------------------------


def bad_photo() -> AppError:
    return AppError(422, "INVALID_PHOTO", "This file isn't a photo we can use. Try a JPEG, PNG or HEIC photo.")


def too_big() -> AppError:
    mb = settings.photo_max_bytes // (1024 * 1024)
    return AppError(413, "PHOTO_TOO_BIG", f"This photo is too big. The limit is {mb} MB.")


def clean_photo(data: bytes) -> bytes:
    """Check the bytes are a JPEG, PNG or HEIC photo and return a clean JPEG: upright, at most
    `photo_max_side` pixels, with no hidden data. Raises INVALID_PHOTO otherwise."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            image = Image.open(io.BytesIO(data), formats=FORMATS)
            if image.width * image.height > MAX_PIXELS:
                raise bad_photo()
            image.load()
            image = ImageOps.exif_transpose(image)  # phones store "rotate me" in EXIF, which is about to go
    except AppError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, Image.DecompressionBombWarning, OSError, ValueError, SyntaxError) as exc:
        raise bad_photo() from exc

    if image.mode in ("RGBA", "LA", "P"):
        image = image.convert("RGBA")
        background = Image.new("RGB", image.size, (255, 255, 255))  # transparent parts become white
        background.paste(image, mask=image.getchannel("A"))
        image = background
    else:
        image = image.convert("RGB")
    image.thumbnail((settings.photo_max_side, settings.photo_max_side))

    # A brand-new image with only the pixels: nothing from the original file's metadata comes along.
    clean = Image.new("RGB", image.size)
    clean.paste(image)
    out = io.BytesIO()
    clean.save(out, "JPEG", quality=85, optimize=True)
    return out.getvalue()


# --- Links ----------------------------------------------------------------------------------------


def _signature(key: str, expires: int) -> str:
    secret = hashlib.sha256(b"photo-links:" + settings.jwt_secret.encode()).digest()
    digest = hmac.new(secret, f"{key}.{expires}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def link(key: str, now: float | None = None) -> str:
    """A link to the photo, valid for `photo_link_seconds` to 5 minutes more. Rounded so the app gets the
    same link for a while and can keep the image cached. Relative: the app adds the API address."""
    now = time.time() if now is None else now
    expires = (int(now) + settings.photo_link_seconds) // LINK_STEP_SECONDS * LINK_STEP_SECONDS + LINK_STEP_SECONDS
    return f"/photos/{key}?expires={expires}&sig={_signature(key, expires)}"


def own_link(user: User) -> str | None:
    return link(user.photo_key) if user.photo_key else None


def shared_link(partner: User) -> str | None:
    """The partner's face for someone else's profile: only if they have a photo and share it."""
    return link(partner.photo_key) if partner.photo_key and partner.share_photo else None


def read_photo(key: str, expires: int, sig: str) -> bytes:
    if not hmac.compare_digest(sig.encode(), _signature(key, expires).encode()):
        raise AppError(404, "PHOTO_NOT_FOUND", "This photo doesn't exist.")
    if expires < time.time():
        raise AppError(410, "PHOTO_LINK_EXPIRED", "This photo link has expired. Refresh to get a new one.")
    data = store.load(key)
    if data is None:
        raise AppError(404, "PHOTO_NOT_FOUND", "This photo doesn't exist.")
    return data


# --- Changing your photo --------------------------------------------------------------------------


async def forget(key: str | None) -> None:
    """forget_file, off the event loop (the store may be a network call)."""
    await asyncio.to_thread(forget_file, key)


def forget_file(key: str | None) -> None:
    """Delete a photo file that is no longer used. Never raises: a leftover file is harmless."""
    if key is None:
        return
    try:
        store.delete(key)
    except Exception:
        log.exception("Could not delete photo %s", key)


async def upload(db: AsyncSession, user: User, data: bytes) -> str:
    """Set a new photo. Returns its link. The old file is deleted once the new one is saved."""
    user_id = user.id
    clean = await asyncio.to_thread(clean_photo, data)

    await lock_users(db, user_id)
    now = datetime.now(UTC)
    recent = select(func.count()).where(
        PhotoUpload.user_id == user_id,
        PhotoUpload.kind == "profile",
        PhotoUpload.created_at > now - timedelta(hours=1),
    )
    if (await db.scalar(recent) or 0) >= settings.photo_uploads_per_hour:
        await db.rollback()
        raise AppError(429, "TOO_MANY_PHOTO_UPLOADS", "You've changed your photo a lot. Try again later.")
    fresh = await db.get(User, user_id, populate_existing=True)
    if fresh is None:
        await db.rollback()
        raise AppError(401, "INVALID_TOKEN", "Access token is invalid or expired.")

    key = f"{secrets.token_urlsafe(18)}.jpg"
    await asyncio.to_thread(store.save, key, clean)
    old = fresh.photo_key
    fresh.photo_key = key
    db.add(PhotoUpload(user_id=user_id, created_at=now))
    try:
        await db.commit()
    except BaseException:
        forget_file(key)  # not awaited: this may be a cancellation, and the file must still go
        raise
    await forget(old)
    return link(key)


async def remove(db: AsyncSession, user: User) -> None:
    user_id = user.id
    await lock_users(db, user_id)
    fresh = await db.get(User, user_id, populate_existing=True)
    if fresh is None or fresh.photo_key is None:
        await db.rollback()
        return
    old, fresh.photo_key = fresh.photo_key, None
    await db.commit()
    await forget(old)


async def set_sharing(db: AsyncSession, user: User, share: bool) -> None:
    user_id = user.id
    await lock_users(db, user_id)
    fresh = await db.get(User, user_id, populate_existing=True)
    if fresh is not None:
        fresh.share_photo = share
    await db.commit()


# --- Reports and clean-up -------------------------------------------------------------------------


async def report(db: AsyncSession, reporter: User, key: str, reason: str) -> None:
    reporter_id = reporter.id
    owner_id: uuid.UUID | None = await db.scalar(select(User.id).where(User.photo_key == key))
    if owner_id is None:
        raise AppError(404, "PHOTO_NOT_FOUND", "This photo doesn't exist.")
    if owner_id == reporter_id:
        raise AppError(409, "OWN_PHOTO", "You can't report your own photo.")
    await db.execute(
        insert(PhotoReport)
        .values(reporter_id=reporter_id, owner_id=owner_id, photo_key=key, reason=reason)
        .on_conflict_do_nothing(constraint="uq_photo_reports_reporter_photo")
    )
    await db.commit()


async def forget_old_uploads(db: AsyncSession) -> None:
    """Upload records are only needed for the hourly limit. Called by the clean-up job."""
    await db.execute(delete(PhotoUpload).where(PhotoUpload.created_at < datetime.now(UTC) - timedelta(days=1)))
    await db.commit()
