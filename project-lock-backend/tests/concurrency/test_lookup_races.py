"""Many lookups at the same moment can't get past the hourly limit."""

import asyncio

import httpx
import pytest

from app.core.config import settings
from tests.conftest import NewUserFn


async def test_simultaneous_lookups_stop_at_the_limit(
    client: httpx.AsyncClient, new_user: NewUserFn, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "lookups_per_hour", 5)
    alice = await new_user("Alice")
    responses = await asyncio.gather(
        *(
            client.get("/users/lookup", params={"phone": f"+1 415 555 {200 + i:04d}"}, headers=alice.headers)
            for i in range(10)
        )
    )
    assert sorted(r.status_code for r in responses) == [200] * 5 + [429] * 5
