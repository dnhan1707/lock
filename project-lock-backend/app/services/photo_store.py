"""Where profile photo files live (versions/version4.md part 3, "How it works").

Everything goes through `PhotoStore`, so the storage can change without touching the rest:
- `LocalPhotoStore`: a folder on the server (a Docker volume). Used now.
- Before going online: a storage service (planned: Cloudflare R2) with the same three methods.
- Tests use `MemoryPhotoStore`.
"""

import os
import tempfile
from pathlib import Path
from typing import Protocol


class PhotoStore(Protocol):
    def save(self, key: str, data: bytes) -> None: ...
    def load(self, key: str) -> bytes | None: ...
    def delete(self, key: str) -> None: ...


class LocalPhotoStore:
    def __init__(self, folder: str) -> None:
        self.folder = Path(folder)

    def _path(self, key: str) -> Path:
        # Keys are made by us (letters, digits, - and _), never by the user; this is a second guard.
        if not key or "/" in key or "\\" in key or key.startswith("."):
            raise ValueError("bad photo key")
        return self.folder / key

    def save(self, key: str, data: bytes) -> None:
        self.folder.mkdir(parents=True, exist_ok=True)
        # Write to a temporary file, then rename: a reader never sees half a photo.
        fd, tmp = tempfile.mkstemp(dir=self.folder, prefix=".upload-")
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(data)
            os.replace(tmp, self._path(key))
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise

    def load(self, key: str) -> bytes | None:
        try:
            return self._path(key).read_bytes()
        except (FileNotFoundError, ValueError):
            return None

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)


class MemoryPhotoStore:
    """For tests: nothing touches the disk."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}

    def save(self, key: str, data: bytes) -> None:
        self.files[key] = data

    def load(self, key: str) -> bytes | None:
        return self.files.get(key)

    def delete(self, key: str) -> None:
        self.files.pop(key, None)
