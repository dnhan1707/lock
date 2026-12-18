"""Version 5 "Together" (versions/version5.md)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import AnyHttpUrl, BaseModel, Field, field_validator

from app.core.together import Mood, PlanKind

Who = Literal["me", "partner"]


def _strip(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


# --- Right now ------------------------------------------------------------------------------------


class MoodRequest(BaseModel):
    mood: Mood
    note: str | None = Field(default=None, max_length=60, description="Optional, up to 60 characters.")

    @field_validator("note")
    @classmethod
    def _note(cls, value: str | None) -> str | None:
        return _strip(value)


class MoodInfo(BaseModel):
    mood: Mood
    note: str | None
    set_at: datetime


# --- Our list -------------------------------------------------------------------------------------


class PlanCreate(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    kind: PlanKind = "other"

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Give the plan a name.")
        return value


class PlanUpdate(BaseModel):
    """Only the fields sent are changed."""

    title: str | None = Field(default=None, min_length=1, max_length=80)
    kind: PlanKind | None = None
    done: bool | None = Field(default=None, description="Tick off (true) or bring back (false).")

    @field_validator("title")
    @classmethod
    def _title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Give the plan a name.")
        return value


class PlanInfo(BaseModel):
    id: uuid.UUID
    title: str
    kind: PlanKind
    added_by: Who | None = Field(description="Null if the person who added it deleted their account.")
    created_at: datetime
    done_at: datetime | None
    done_by: Who | None


class PlansResponse(BaseModel):
    plans: list[PlanInfo] = Field(description="Open plans first (newest first), then done ones (latest first).")


# --- Wishlists ------------------------------------------------------------------------------------


class WishFields(BaseModel):
    link: AnyHttpUrl | None = Field(default=None, description="A web address (http or https), up to 500 characters.")
    price: str | None = Field(default=None, max_length=20)
    note: str | None = Field(default=None, max_length=200)

    @field_validator("link", mode="before")
    @classmethod
    def _link(cls, value: object) -> object:
        if isinstance(value, str):
            value = value.strip()
            if not value:
                return None
            if len(value) > 500:
                raise ValueError("This link is too long.")
        return value

    @field_validator("price", "note")
    @classmethod
    def _text(cls, value: str | None) -> str | None:
        return _strip(value)


class WishCreate(WishFields):
    title: str = Field(min_length=1, max_length=80)
    starred: bool = False

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Give the wish a name.")
        return value


class WishUpdate(WishFields):
    """Only the fields sent are changed. Send null to clear link, price or note."""

    title: str | None = Field(default=None, min_length=1, max_length=80)
    starred: bool | None = None
    received: bool | None = Field(default=None, description='"Got it 🎉" (true), or not yet (false).')

    @field_validator("title")
    @classmethod
    def _title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Give the wish a name.")
        return value


class WishInfo(BaseModel):
    id: uuid.UUID
    title: str
    link: str | None
    price: str | None
    note: str | None
    starred: bool
    photo_url: str | None = Field(description="Relative, expiring link (like profile photos).")
    received_at: datetime | None
    created_at: datetime


class PartnerWishInfo(WishInfo):
    claimed_by_me: bool = Field(description='"I\'ll get this": only you see it, never your partner.')


class WishesResponse(BaseModel):
    wishes: list[WishInfo] = Field(description="Starred first, then newest; received ones last.")


class PartnerWishesResponse(BaseModel):
    wishes: list[PartnerWishInfo]
