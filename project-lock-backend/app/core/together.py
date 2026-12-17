"""The fixed choices of Version 5 (versions/version5.md). The app has the same lists; the API schema checks
them, so the two can't drift apart without the type check failing."""

from typing import Literal

# "Right now": key -> (emoji, label). Doing first, then feeling.
MOODS: dict[str, tuple[str, str]] = {
    "gaming": ("🎮", "Gaming"),
    "coffee": ("☕", "Coffee"),
    "working": ("💼", "Working"),
    "studying": ("📚", "Studying"),
    "working_out": ("🏋️", "Working out"),
    "cooking": ("🍳", "Cooking"),
    "eating": ("🍜", "Eating"),
    "on_the_road": ("🚗", "On the road"),
    "travelling": ("✈️", "Travelling"),
    "shopping": ("🛍️", "Shopping"),
    "watching": ("📺", "Watching something"),
    "music": ("🎧", "Music"),
    "sleeping": ("😴", "Sleeping"),
    "self_care": ("🛁", "Self-care"),
    "out_with_friends": ("🎉", "Out with friends"),
    "missing_you": ("🥰", "Missing you"),
    "happy": ("😊", "Happy"),
    "chill": ("😌", "Chill"),
    "tired": ("🥱", "Tired"),
    "stressed": ("😤", "Stressed"),
    "sick": ("🤒", "Sick"),
    "need_a_hug": ("🥺", "Need a hug"),
    "excited": ("🤩", "Excited"),
}

Mood = Literal[
    "gaming", "coffee", "working", "studying", "working_out", "cooking", "eating", "on_the_road", "travelling",
    "shopping", "watching", "music", "sleeping", "self_care", "out_with_friends",
    "missing_you", "happy", "chill", "tired", "stressed", "sick", "need_a_hug", "excited",
]  # fmt: skip

# "Our list": the kind of plan, shown as an emoji in the app.
PlanKind = Literal["food", "trip", "watch", "outdoors", "make", "event", "other"]
