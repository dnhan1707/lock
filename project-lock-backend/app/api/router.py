from fastapi import APIRouter

from app.api import auth, dev, health, invites, me

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(invites.router)
api_router.include_router(dev.router)
