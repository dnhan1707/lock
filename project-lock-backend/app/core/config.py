from typing import Literal

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # extra="ignore" because .env also holds POSTGRES_* values used only by docker-compose.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str

    # Auth
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 30

    # Used to read phone numbers typed without a "+country code" prefix.
    default_phone_region: str = "US"

    # Browsers only let the web build of the app (another origin) call the API if it is listed here.
    # Native iOS/Android apps are not affected. Override with CORS_ORIGINS='["https://..."]'.
    cors_origins: list[str] = ["http://localhost:8081"]

    # Invites
    invite_ttl_hours: int = 24
    # The token is appended to this to build the link A shares. Later: an https URL with a web fallback.
    invite_link_base: str = "projectlock://invite/"
    breakup_link_base: str = "projectlock://breakup/"

    # Account deletion: how long a scheduled deletion waits, and how often the API removes accounts
    # whose time has come (0 turns the background clean-up off; run `python -m app.jobs.purge` instead).
    account_deletion_days: int = 30
    purge_interval_seconds: int = 3600

    # Phone codes (Version 3). Real SMS is not built yet: every code is this fixed value, set in .env
    # (VERIFICATION_FIXED_CODE). Unset means no codes can be sent at all. Refused in production.
    verification_fixed_code: str | None = None
    verification_code_ttl_minutes: int = 10
    verification_max_attempts: int = 5
    verification_resend_seconds: int = 30

    # Looking someone up by phone number (Version 3): searches allowed per user per hour.
    lookups_per_hour: int = 30

    # Push notifications (Version 4) through Expo's push service. PUSH_ENABLED=false sends nothing.
    # EXPO_ACCESS_TOKEN is only needed if "enhanced push security" is turned on for the Expo project.
    push_enabled: bool = True
    expo_push_url: str = "https://exp.host/--/api/v2/push/send"
    expo_access_token: str | None = None
    push_timeout_seconds: float = 10
    push_max_phones: int = 10  # phones per account; the oldest is dropped
    deletion_reminder_days: int = 3  # "Your account will be deleted in 3 days"

    # Profile photos (Version 4 part 3). Photo links stop working after
    # photo_link_seconds (rounded up to the next 5 minutes, so the same link is reused for a while).
    # Where photo files go: "local" (photo_dir, a Docker volume) or "s3" (a private bucket, see the README).
    photo_store: Literal["local", "s3"] = "local"
    photo_dir: str = "/data/photos"
    s3_bucket: str | None = None
    s3_region: str | None = None
    s3_prefix: str = "photos/"  # object names start with this; keep it if other things share the bucket
    # The bucket's access key (an IAM user allowed only Put/Get/Delete on it). Unset: boto3's usual sources
    # (for example a role on the server). SecretStr so it's never printed.
    aws_access_key_id: SecretStr | None = None
    aws_secret_access_key: SecretStr | None = None
    photo_max_bytes: int = 5 * 1024 * 1024
    photo_max_side: int = 1024  # pixels; bigger photos are shrunk
    photo_link_seconds: int = 600
    photo_uploads_per_hour: int = 10

    # Version 5 "Together".
    mood_fades_after_hours: int = 12  # an older "Right now" isn't shown
    mood_notify_every_minutes: int = 10  # at most one "Bob: 🎮 Gaming" notification per this many minutes
    max_plans: int = 200
    max_wishes: int = 100
    wish_photo_uploads_per_hour: int = 30

    @field_validator("s3_bucket", "s3_region")
    @classmethod
    def _blank_s3_means_unset(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @field_validator("verification_fixed_code")
    @classmethod
    def _blank_means_unset(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @model_validator(mode="after")
    def _refuse_weak_secret_in_production(self) -> "Settings":
        if self.app_env == "production" and (len(self.jwt_secret) < 32 or self.jwt_secret.startswith("dev-")):
            raise ValueError("JWT_SECRET must be a strong random secret (32+ characters) in production")
        if self.photo_store == "s3" and not self.s3_bucket:
            raise ValueError("S3_BUCKET is required when PHOTO_STORE=s3")
        if self.app_env == "production" and self.verification_fixed_code is not None:
            # A fixed code lets anyone verify any number and reset anyone's password.
            raise ValueError("VERIFICATION_FIXED_CODE must not be set in production")
        return self


settings = Settings()
