"""Where profile photo files live (versions/version4.md part 3, "How it works").

Everything goes through `PhotoStore`, so the storage can change without touching the rest:
- `LocalPhotoStore`: a folder on the server (a Docker volume). The default for local development.
- `S3PhotoStore`: an Amazon S3 bucket (PHOTO_STORE=s3). The bucket stays private: the app never talks to S3,
  it gets photos through the server's signed links, exactly as with the folder.
- Tests use `MemoryPhotoStore`.

The methods are blocking (disk or network): call them from a thread (asyncio.to_thread), not the event loop.
"""

import os
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    from app.core.config import Settings


def check_key(key: str) -> str:
    # Keys are made by us (letters, digits, - and _), never by the user; this is a second guard.
    if not key or "/" in key or "\\" in key or key.startswith("."):
        raise ValueError("bad photo key")
    return key


class PhotoStore(Protocol):
    def save(self, key: str, data: bytes) -> None: ...
    def load(self, key: str) -> bytes | None: ...
    def delete(self, key: str) -> None: ...


class LocalPhotoStore:
    def __init__(self, folder: str) -> None:
        self.folder = Path(folder)

    def _path(self, key: str) -> Path:
        return self.folder / check_key(key)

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


class S3PhotoStore:
    """Photos as objects named `<prefix><key>` in one bucket. Credentials come from the usual AWS places
    (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY in the environment); they need only Put, Get and Delete."""

    def __init__(
        self,
        bucket: str,
        region: str | None,
        prefix: str = "",
        *,
        access_key_id: str | None = None,
        secret_access_key: str | None = None,
    ) -> None:
        import boto3
        from botocore.config import Config

        self.bucket = bucket
        self.prefix = prefix
        self.client = boto3.client(
            "s3",
            region_name=region,
            aws_access_key_id=access_key_id,
            aws_secret_access_key=secret_access_key,
            config=Config(connect_timeout=5, read_timeout=15, retries={"max_attempts": 3, "mode": "standard"}),
        )

    def _name(self, key: str) -> str:
        return self.prefix + check_key(key)

    def save(self, key: str, data: bytes) -> None:
        # One request: S3 never shows half an object.
        self.client.put_object(Bucket=self.bucket, Key=self._name(key), Body=data, ContentType="image/jpeg")

    def load(self, key: str) -> bytes | None:
        try:
            name = self._name(key)
        except ValueError:
            return None
        from botocore.exceptions import ClientError

        try:
            return self.client.get_object(Bucket=self.bucket, Key=name)["Body"].read()
        except ClientError as exc:
            # "Not there". (Without s3:ListBucket, S3 answers AccessDenied instead, which is raised: a setup error.)
            if exc.response.get("Error", {}).get("Code") in ("NoSuchKey", "404"):
                return None
            raise

    def delete(self, key: str) -> None:
        # Deleting a missing object is not an error in S3.
        self.client.delete_object(Bucket=self.bucket, Key=self._name(key))


def make_store(settings: "Settings") -> PhotoStore:
    if settings.photo_store == "s3":
        assert settings.s3_bucket  # checked by Settings
        key_id, secret = settings.aws_access_key_id, settings.aws_secret_access_key
        return S3PhotoStore(
            settings.s3_bucket,
            settings.s3_region,
            settings.s3_prefix,
            access_key_id=key_id.get_secret_value() if key_id else None,
            secret_access_key=secret.get_secret_value() if secret else None,
        )
    return LocalPhotoStore(settings.photo_dir)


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
