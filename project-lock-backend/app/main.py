import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import settings
from app.core.errors import register_error_handlers
from app.db.session import engine
from app.jobs.purge import purge_forever


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Removes accounts whose scheduled deletion date has passed (versions/version2.md).
    purge = asyncio.create_task(purge_forever()) if settings.purge_interval_seconds > 0 else None
    yield
    if purge is not None:
        purge.cancel()
    await engine.dispose()


app = FastAPI(title="Project Lock API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)
register_error_handlers(app)
app.include_router(api_router)
