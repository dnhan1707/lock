from fastapi import APIRouter

from app.api import auth, breakups, dev, health, invites, lock, lookup, me, photos, together

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(invites.router)
api_router.include_router(lock.router)
api_router.include_router(breakups.router)
api_router.include_router(lookup.router)
api_router.include_router(photos.router)
api_router.include_router(together.router)
api_router.include_router(dev.router)
