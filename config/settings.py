from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "Discoteca Reservas"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "change-me"
    HOLD_TIME_MINUTES: int = 10

    DATABASE_URL: str = "sqlite+aiosqlite:///./discoteca.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    CORS_ORIGINS: str = "http://localhost:8000"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    QR_SECRET: str = "change-me-qr"
    GUEST_PASS_BASE_URL: str = "http://localhost:8000/p/"

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def hold_ttl_seconds(self) -> int:
        return self.HOLD_TIME_MINUTES * 60


settings = Settings()
