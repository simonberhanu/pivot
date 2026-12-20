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

    # Auth, in order of precedence:
    #  1. NEON_AUTH_BASE_URL set (Neon injects it into Neon Functions once Neon Auth is on the branch):
    #     the API signs users in through Neon Auth and accepts its session token as a Bearer token.
    #  2. AUTH_JWKS_URL set: any JWT issuer; the token's `sub` is the user id.
    #  3. Neither: single-user mode, everything belongs to DEMO_USER_ID (local development).
    neon_auth_base_url: str = ""
    auth_jwks_url: str = ""
    auth_issuer: str = ""
    auth_audience: str = ""
    demo_user_id: str = "demo-user"
    # Origin sent to Neon Auth on the browser's behalf; must be one of its trusted origins.
    # Defaults to the first CORS origin.
    auth_origin: str = ""
    signup_open: bool = True

    # Finder: outbound fetches for link import and job boards.
    fetch_timeout_seconds: float = 10.0
    fetch_max_bytes: int = 2_000_000

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def auth_mode(self) -> str:
        if self.neon_auth_base_url:
            return "neon"
        if self.auth_jwks_url:
            return "jwt"
        return "demo"

    @property
    def auth_origin_header(self) -> str:
        return self.auth_origin or (self.cors_origin_list[0] if self.cors_origin_list else "")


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
