"""Photos under simultaneous requests: no lost files, no leftover files."""

import asyncio
import io

import httpx
from PIL import Image

from app.services.photo_store import MemoryPhotoStore
from tests.conftest import NewUserFn


def _picture(color: tuple[int, int, int]) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (50, 50), color).save(out, "JPEG")
    return out.getvalue()


async def test_several_uploads_at_once_leave_exactly_one_photo(
    client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore
) -> None:
    alice = await new_user("Alice")
    headers = {**alice.headers, "Content-Type": "image/jpeg"}
    responses = await asyncio.gather(
        *(client.put("/me/photo", content=_picture((i * 40, 0, 0)), headers=headers) for i in range(4))
    )
    assert all(r.status_code == 200 for r in responses)
    me = (await client.get("/me", headers=alice.headers)).json()
    assert me["photo_url"] is not None
    key = me["photo_url"].split("?")[0].removeprefix("/photos/")
    assert list(photo_store.files) == [key]  # the winner's file, and nothing left over


async def test_removing_while_uploading(client: httpx.AsyncClient, new_user: NewUserFn, photo_store: MemoryPhotoStore) -> None:
    alice = await new_user("Alice")
    upload, remove = await asyncio.gather(
        client.put("/me/photo", content=_picture((0, 255, 0)), headers={**alice.headers, "Content-Type": "image/jpeg"}),
        client.delete("/me/photo", headers=alice.headers),
    )
    assert upload.status_code == 200 and remove.status_code == 204
    me = (await client.get("/me", headers=alice.headers)).json()
    # Whichever came last wins, and the files match the account.
    if me["photo_url"] is None:
        assert photo_store.files == {}
    else:
        assert list(photo_store.files) == [me["photo_url"].split("?")[0].removeprefix("/photos/")]
