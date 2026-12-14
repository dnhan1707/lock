"""Remove accounts whose scheduled deletion date has passed, and forget search records older than a day.

The API does this by itself every PURGE_INTERVAL_SECONDS (see app/main.py). To run it once by hand:
    docker compose run --rm api python -m app.jobs.purge
"""

import asyncio
import logging

from app.core.config import settings
from app.db.session import SessionLocal, engine
from app.services.accounts import purge_due_accounts
from app.services.lookup import forget_old_lookups

log = logging.getLogger(__name__)


async def purge_once() -> int:
    async with SessionLocal() as db:
        removed = await purge_due_accounts(db)
        await forget_old_lookups(db)
        return removed


async def purge_forever() -> None:
    """Background loop started with the API. An error is logged, never fatal: the next round retries."""
    while True:
        try:
            await purge_once()
        except Exception:
            log.exception("Account purge failed; retrying next round")
        await asyncio.sleep(settings.purge_interval_seconds)


async def _main() -> None:
    removed = await purge_once()
    print(f"Removed {removed} account(s).")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(_main())
