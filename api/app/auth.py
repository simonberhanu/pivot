"""Who is calling.

With AUTH_JWKS_URL set (e.g. Neon Auth's JWKS endpoint), every request needs a
`Authorization: Bearer <jwt>` header; the token's `sub` is the user id. Without it the API
runs in single-user mode as DEMO_USER_ID, which is what local development and the seed use.
"""

from functools import lru_cache

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings, get_settings
from .db import get_session
from .models import Profile

_known_users: set[str] = set()


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True)


def _user_from_token(token: str, settings: Settings) -> str:
    try:
        key = _jwks_client(settings.auth_jwks_url).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            key.key,
            algorithms=["RS256", "ES256", "EdDSA"],
            audience=settings.auth_audience or None,
            issuer=settings.auth_issuer or None,
            options={"verify_aud": bool(settings.auth_audience), "verify_iss": bool(settings.auth_issuer)},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc
    sub = claims.get("sub")
    if not sub:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token has no subject")
    return str(sub)


async def current_user(
    authorization: str | None = Header(default=None),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> str:
    if settings.auth_enabled:
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
        user_id = _user_from_token(authorization.split(" ", 1)[1].strip(), settings)
    else:
        user_id = settings.demo_user_id
    if user_id not in _known_users:
        # First request from a new user creates their profile.
        await session.execute(
            insert(Profile).values(id=user_id).on_conflict_do_nothing(index_elements=["id"])
        )
        await session.commit()
        _known_users.add(user_id)
    return user_id
