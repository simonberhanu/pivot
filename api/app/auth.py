"""Who is calling.

Three modes (see Settings.auth_mode):

* neon: users sign in through this API (routers/auth.py), which talks to Neon Auth (Better Auth)
  server-side and returns the session token. The browser sends it back as `Authorization: Bearer`.
  Signing in server-side keeps working on iPhone, where Safari blocks Neon Auth's third-party cookie.
* jwt:  any JWT issuer with a JWKS endpoint; the token's `sub` is the user id.
* demo: no auth; everything belongs to DEMO_USER_ID (local development and tests).
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from functools import lru_cache

import httpx
import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from .config import Settings, get_settings
from .db import get_session
from .models import Profile

SESSION_COOKIE = "__Secure-neon-auth.session_token"
SESSION_TTL = 300  # seconds a verified session token is trusted before asking Neon Auth again

_known_users: set[str] = set()


@dataclass
class AuthUser:
    id: str
    email: str | None = None
    name: str | None = None


# ---------- Neon Auth (Better Auth) ----------


@dataclass
class AuthReply:
    status: int
    data: dict | None
    token: str | None


_transport: httpx.AsyncBaseTransport | None = None  # tests swap in a MockTransport


def set_auth_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    global _transport
    _transport = transport
    _sessions.clear()


async def neon_auth_call(
    settings: Settings, path: str, body: dict | None = None, token: str | None = None
) -> AuthReply:
    headers = {"origin": settings.auth_origin_header}
    if token:
        headers["cookie"] = f"{SESSION_COOKIE}={token}"
    async with httpx.AsyncClient(transport=_transport, timeout=10) as client:
        resp = await client.request(
            "POST" if body is not None else "GET",
            settings.neon_auth_base_url.rstrip("/") + path,
            json=body,
            headers=headers,
            follow_redirects=False,
        )
    new_token = None
    for header in resp.headers.get_list("set-cookie"):
        if header.startswith(SESSION_COOKIE + "="):
            new_token = header[len(SESSION_COOKIE) + 1 :].split(";", 1)[0]
    try:
        data = resp.json()
    except ValueError:
        data = None
    return AuthReply(resp.status_code, data if isinstance(data, dict) else None, new_token)


_sessions: dict[str, tuple[AuthUser, float]] = {}


def remember_session(token: str, user: AuthUser) -> None:
    _sessions[token] = (user, time.monotonic() + SESSION_TTL)


def forget_session(token: str) -> None:
    _sessions.pop(token, None)


async def user_from_session(token: str, settings: Settings) -> AuthUser:
    cached = _sessions.get(token)
    if cached and cached[1] > time.monotonic():
        return cached[0]
    try:
        reply = await neon_auth_call(settings, "/get-session", token=token)
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in service unavailable") from exc
    user = (reply.data or {}).get("user") if reply.status == 200 else None
    if not user or not user.get("id"):
        forget_session(token)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Signed out")
    found = AuthUser(id=str(user["id"]), email=user.get("email"), name=user.get("name"))
    remember_session(token, found)
    return found


# ---------- generic JWT ----------


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True)


def _user_from_jwt(token: str, settings: Settings) -> AuthUser:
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
    return AuthUser(id=str(sub), email=claims.get("email"), name=claims.get("name"))


# ---------- dependency ----------


def bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue")
    return authorization.split(" ", 1)[1].strip()


async def ensure_profile(session: AsyncSession, user: AuthUser) -> None:
    if user.id in _known_users:
        return
    await session.execute(
        insert(Profile)
        .values(id=user.id, display_name=user.name or (user.email or "").split("@")[0] or None)
        .on_conflict_do_nothing(index_elements=["id"])
    )
    await session.commit()
    _known_users.add(user.id)


async def current_user(
    authorization: str | None = Header(default=None),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> str:
    mode = settings.auth_mode
    if mode == "neon":
        user = await user_from_session(bearer(authorization), settings)
    elif mode == "jwt":
        user = await run_in_threadpool(_user_from_jwt, bearer(authorization), settings)
    else:
        user = AuthUser(id=settings.demo_user_id)
    await ensure_profile(session, user)
    return user.id
