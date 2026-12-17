"""The S3 photo store, against moto's pretend S3 (nothing leaves the machine)."""

import boto3
import pytest
from moto import mock_aws
from pydantic import ValidationError

from app.core.config import Settings
from app.services.photo_store import LocalPhotoStore, S3PhotoStore, make_store

BUCKET = "test-photos"
FAKE = {"access_key_id": "testing", "secret_access_key": "testing"}


@pytest.fixture
def s3():
    with mock_aws():
        client = boto3.client("s3", region_name="us-east-1", aws_access_key_id="testing", aws_secret_access_key="testing")
        client.create_bucket(Bucket=BUCKET)
        yield client


def _store() -> S3PhotoStore:
    return S3PhotoStore(BUCKET, "us-east-1", "photos/", **FAKE)


def test_save_load_delete(s3) -> None:
    store = _store()
    store.save("abc.jpg", b"jpeg bytes")

    obj = s3.get_object(Bucket=BUCKET, Key="photos/abc.jpg")  # under the prefix
    assert obj["Body"].read() == b"jpeg bytes"
    assert obj["ContentType"] == "image/jpeg"
    assert store.load("abc.jpg") == b"jpeg bytes"

    store.delete("abc.jpg")
    assert store.load("abc.jpg") is None
    assert s3.list_objects_v2(Bucket=BUCKET).get("KeyCount") == 0


def test_missing_photo_is_none_and_deleting_it_is_fine(s3) -> None:
    store = _store()
    assert store.load("nope.jpg") is None
    store.delete("nope.jpg")  # no error


def test_replacing_keeps_one_object(s3) -> None:
    store = _store()
    store.save("abc.jpg", b"one")
    store.save("abc.jpg", b"two")
    assert store.load("abc.jpg") == b"two"


@pytest.mark.parametrize("key", ["", "../users.jpg", "a/b.jpg", ".hidden", "a\\b.jpg"])
def test_bad_keys_never_reach_s3(s3, key: str) -> None:
    store = _store()
    assert store.load(key) is None
    with pytest.raises(ValueError):
        store.save(key, b"x")
    with pytest.raises(ValueError):
        store.delete(key)
    assert s3.list_objects_v2(Bucket=BUCKET).get("KeyCount") == 0


def test_other_s3_errors_are_raised(s3) -> None:
    store = S3PhotoStore("bucket-that-does-not-exist", "us-east-1", "photos/", **FAKE)
    with pytest.raises(Exception, match="NoSuchBucket"):
        store.load("abc.jpg")


def _settings(**values: object) -> Settings:
    base = {"database_url": "postgresql+asyncpg://x/y", "jwt_secret": "x" * 40}
    return Settings(_env_file=None, **(base | values))  # type: ignore[arg-type]


def test_make_store_picks_the_setting(s3) -> None:
    assert isinstance(make_store(_settings(photo_store="local", photo_dir="/tmp/p")), LocalPhotoStore)
    store = make_store(
        _settings(photo_store="s3", s3_bucket=BUCKET, s3_region="us-east-1", aws_access_key_id="testing", aws_secret_access_key="testing")
    )
    assert isinstance(store, S3PhotoStore)
    store.save("k.jpg", b"x")  # the settings' bucket, prefix and keys are the ones used
    assert s3.get_object(Bucket=BUCKET, Key="photos/k.jpg")["Body"].read() == b"x"


def test_s3_needs_a_bucket() -> None:
    with pytest.raises(ValidationError, match="S3_BUCKET is required"):
        _settings(photo_store="s3", s3_bucket="  ")


def test_keys_are_never_printed() -> None:
    settings = _settings(aws_secret_access_key="very-secret")
    assert "very-secret" not in repr(settings)
    assert "very-secret" not in str(settings.model_dump())
