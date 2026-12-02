from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "BayTwin"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    ALLOW_PUBLIC_DEMO: bool = False
    API_V1_PREFIX: str = "/api/v1"

    # Database: PostgreSQL+PostGIS in production; SQLite for zero-dependency local dev
    DATABASE_URL: str = "sqlite:///./warehouse_twin.db"

    # Security
    SECRET_KEY: str = "dev-warehouse-twin-jwt-secret-change-in-production-32bytes"
    ENCRYPTION_KEY: str = "dev-warehouse-twin-fernet-key-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14

    # CORS
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,https://warehouse-a92fa.web.app,https://warehouse-a92fa.firebaseapp.com"

    # Optional external services
    REDIS_URL: str = "redis://localhost:6379/0"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    STRIPE_SECRET_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""
    MINIO_ENDPOINT: str = "localhost:9000"
    MINIO_BUCKET: str = "warehouse-twin-assets"

    # Rate limiting
    RATE_LIMIT_PER_MINUTE: int = 240

    # Dedicated SaaS Platform Super Admin (completely separate from demo workspace)
    SUPER_ADMIN_EMAIL: str = "admin@baytwin.ai"
    SUPER_ADMIN_PASSWORD: str = "BayTwinAdmin2026!"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    def validate_production_secrets(self) -> None:
        if self.ENVIRONMENT.lower() == "production":
            if self.SECRET_KEY.startswith("dev-") or len(self.SECRET_KEY) < 32:
                raise RuntimeError("SECRET_KEY must be a strong 32+ char secret in production")
            if self.ENCRYPTION_KEY.startswith("dev-") or len(self.ENCRYPTION_KEY) < 24:
                raise RuntimeError("ENCRYPTION_KEY must be a strong secret in production")


@lru_cache
def get_settings() -> Settings:
    return Settings()
