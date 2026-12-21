"""Profile photos (versions/version4.md part 3)."""

import asyncio
from typing import Annotated

from fastapi import APIRouter, Path, Query, Request, Response, status

from app.api.deps import DbSession, VerifiedUser
from app.core.config import settings
from app.schemas.photo import PhotoReportRequest, PhotoSharingRequest, PhotoUploaded
from app.services import photos as photo_service

router = APIRouter(tags=["photos"])

# Keys are made by the server: 24 URL-safe characters + ".jpg".
PhotoKey = Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{24}\.jpg$")]


async def read_body(request: Request) -> bytes:
    """The raw request body, refusing anything over the size limit without reading it all."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > settings.photo_max_bytes:
        raise photo_service.too_big()
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > settings.photo_max_bytes:
            raise photo_service.too_big()
    return bytes(body)


# The OpenAPI description of "the body is an image file", shared with wish photos (Version 5).
IMAGE_BODY = {
    "requestBody": {
        "required": True,
        "content": {
            "image/jpeg": {"schema": {"type": "string", "format": "binary"}},
            "image/png": {"schema": {"type": "string", "format": "binary"}},
            "image/heic": {"schema": {"type": "string", "format": "binary"}},
        },
    }
}


@router.put("/me/photo", openapi_extra=IMAGE_BODY)
async def upload_photo(request: Request, user: VerifiedUser, db: DbSession) -> PhotoUploaded:
    """Set my profile photo. Send the image file itself as the body (JPEG, PNG or HEIC, up to 5 MB).
    It is shrunk, turned upright and saved without any hidden data (no location). Replaces the old photo."""
    data = await read_body(request)
    return PhotoUploaded(photo_url=await photo_service.upload(db, user, data))


@router.delete("/me/photo", status_code=status.HTTP_204_NO_CONTENT)
async def remove_photo(user: VerifiedUser, db: DbSession) -> None:
    """Remove my photo: my initials are shown instead. Fine to call with no photo."""
    await photo_service.remove(db, user)


@router.put("/me/photo-sharing", status_code=status.HTTP_204_NO_CONTENT)
async def set_photo_sharing(body: PhotoSharingRequest, user: VerifiedUser, db: DbSession) -> None:
    """Show (or stop showing) my photo on my partner's profile. Works at once, also in the middle of a lock."""
    await photo_service.set_sharing(db, user, body.share)


@router.get(
    "/photos/{key}",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}, "description": "The photo."}},
)
async def get_photo(key: PhotoKey, expires: Annotated[int, Query()], sig: Annotated[str, Query(max_length=64)]) -> Response:
    """A photo, through a link from GET /me or GET /users/lookup. No login needed (an image view can't send
    one), but the link is signed and stops working after a few minutes."""
    data = await asyncio.to_thread(photo_service.read_photo, key, expires, sig)  # the store may be S3
    return Response(
        content=data,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/photos/{key}/reports", status_code=status.HTTP_204_NO_CONTENT)
async def report_photo(key: PhotoKey, body: PhotoReportRequest, user: VerifiedUser, db: DbSession) -> None:
    """Report a photo you can see. Saved for review; the photo stays up. Reporting it again counts once."""
    await photo_service.report(db, user, key, body.reason)
