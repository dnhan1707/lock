from typing import Annotated

from pydantic import BaseModel, StringConstraints

# What Expo gives the app, e.g. "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]".
ExpoPushToken = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=200, pattern=r"^Expo(nent)?PushToken\[[^\[\]\s]+\]$")
]


class PushTokenRequest(BaseModel):
    token: ExpoPushToken
