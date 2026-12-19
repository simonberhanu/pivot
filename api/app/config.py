from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Neon: use the *pooled* connection string here (host contains "-pooler").
    database_url: str = "postgresql://postgres:postgres@localhost:5432/pivot"
    # Neon: use the *direct* connection string for migrations. Falls back to database_url.
    migration_database_url: str | None = None

    # Comma-separated browser origins allowed to call the API.
    cors_origins: str = "http://localhost:5173"

    # Auth. When jwks_url is empty the API runs in single-user mode as `demo_user_id`.
    auth_jwks_url: str = ""
    auth_issuer: str = ""
    auth_audience: str = ""
    demo_user_id: str = "demo-user"

    # Finder: outbound fetches for link import and job boards.
    fetch_timeout_seconds: float = 10.0
    fetch_max_bytes: int = 2_000_000

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def auth_enabled(self) -> bool:
        return bool(self.auth_jwks_url)


@lru_cache
def get_settings() -> Settings:
    return Settings()


def to_asyncpg_url(url: str) -> tuple[str, dict]:
    """Turn a libpq-style URL (as Neon hands out) into an SQLAlchemy asyncpg URL + connect args.

    asyncpg does not understand libpq's `sslmode` / `channel_binding` query parameters, so they
    are stripped and translated into the `ssl` connect argument.
    """
    parts = urlsplit(url)
    scheme = parts.scheme
    if scheme in ("postgres", "postgresql", "postgresql+psycopg", "postgresql+psycopg2"):
        scheme = "postgresql+asyncpg"
    query = dict(parse_qsl(parts.query))
    connect_args: dict = {}
    sslmode = query.pop("sslmode", None)
    query.pop("channel_binding", None)
    if sslmode in ("require", "verify-ca", "verify-full"):
        connect_args["ssl"] = "require" if sslmode == "require" else True
    if "-pooler" in (parts.hostname or ""):
        # PgBouncer (transaction mode) and asyncpg's statement cache don't mix.
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_cache_size"] = 0
    new = urlunsplit((scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))
    return new, connect_args
