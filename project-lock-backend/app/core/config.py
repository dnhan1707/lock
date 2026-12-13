from pydantic import model_validator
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

    @model_validator(mode="after")
    def _refuse_weak_secret_in_production(self) -> "Settings":
        if self.app_env == "production" and (len(self.jwt_secret) < 32 or self.jwt_secret.startswith("dev-")):
            raise ValueError("JWT_SECRET must be a strong random secret (32+ characters) in production")
        return self


settings = Settings()
