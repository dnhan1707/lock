"""Remove accounts whose scheduled deletion date has passed, remind people whose date is 3 days away,
and forget search and photo-upload records older than a day.

The API does this by itself every PURGE_INTERVAL_SECONDS (see app/main.py). To run it once by hand:
    docker compose run --rm api python -m app.jobs.purge
"""

import asyncio
import logging

from app.core.config import settings
from app.db.session import SessionLocal, engine
from app.services.accounts import purge_due_accounts, remind_due_deletions
from app.services.lookup import forget_old_lookups
from app.services.photos import forget_old_uploads

log = logging.getLogger(__name__)


async def purge_once() -> int:
    async with SessionLocal() as db:
        removed = await purge_due_accounts(db)
        await remind_due_deletions(db)
        await forget_old_lookups(db)
        await forget_old_uploads(db)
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
