from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Phone = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
# ISO 3166 country code, used only when the phone has no "+country code". Defaults to the server setting.
Region = Annotated[str, StringConstraints(pattern=r"^[A-Za-z]{2}$", to_upper=True)]
Password = Annotated[str, Field(min_length=8, max_length=128)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]


# What the user types from the code screen. Loose rules here: a wrong code should get INVALID_CODE.
Code = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]


class PhoneRequest(BaseModel):
    """Ask for a code for this number (signup or password reset)."""

    phone: Phone
    region: Region | None = None


class SignupRequest(BaseModel):
    phone: Phone
    region: Region | None = None
    password: Password
    first_name: Name
    last_name: Name
    code: Code = Field(description="The code from POST /auth/signup/code.")


class PasswordResetRequest(BaseModel):
    phone: Phone
    region: Region | None = None
    code: Code = Field(description="The code from POST /auth/password-reset/code.")
    new_password: Password


class VerifyPhoneRequest(BaseModel):
    code: Code


class LoginRequest(BaseModel):
    phone: Phone
    region: Region | None = None
    # No length rule on login: a wrong password should get INVALID_CREDENTIALS, not a validation error.
    password: Annotated[str, Field(max_length=128)]


class RefreshRequest(BaseModel):
    refresh_token: str


class LogoutRequest(BaseModel):
    refresh_token: str
    # This phone's push token (Version 4): it stops getting notifications for the account.
    push_token: str | None = Field(default=None, max_length=200)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="Seconds until the access token expires.")
