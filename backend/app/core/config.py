from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    mongo_uri: str = "mongodb://localhost:27017"
    db_name: str = "cse_platform"
    jwt_secret: str = "change-me"
    access_minutes: int = 15
    refresh_days: int = 14
    cors_origins: str = "http://localhost:5173"
    cookie_secure: bool = False  # set true behind HTTPS
    auto_seed: bool = True       # load the company list on first start
    scheduler_enabled: bool = True   # background updates (quotes daily after close, history backfill)
    sync_hour: int = 15          # Sri Lanka time; the market closes at 2:30 PM
    sync_minute: int = 0
    live_enabled: bool = True    # poll quotes every ~20 s while the market is open (09:00-15:00 Sri Lanka time)


settings = Settings()

# Entitlements live in config, not scattered across endpoints.
PLAN_LIMITS = {
    "free": {"watchlist": 5},
    "investor": {"watchlist": 50},
    "pro": {"watchlist": 500},
}
