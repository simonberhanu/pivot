"""Sign-in endpoints for Neon Auth mode. The browser never talks to Neon Auth directly."""

import contextlib

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import EmailStr, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import (
    AuthUser,
    bearer,
    ensure_profile,
    forget_session,
    neon_auth_call,
    remember_session,
    user_from_session,
)
from ..config import Settings, get_settings
from ..db import get_session
from ..schemas import Model

router = APIRouter(prefix="/auth", tags=["auth"])


class AuthConfig(Model):
    mode: str
    signup_open: bool


class Credentials(Model):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    name: str | None = Field(default=None, max_length=80)


class SessionUser(Model):
    id: str
    email: str | None
    name: str | None


class SessionOut(Model):
    token: str
    user: SessionUser


@router.get("/config", response_model=AuthConfig)
async def auth_config(settings: Settings = Depends(get_settings)):
    return AuthConfig(mode=settings.auth_mode, signup_open=settings.signup_open)


def _require_neon(settings: Settings) -> None:
    if settings.auth_mode != "neon":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sign-in is not enabled on this server")


async def _start_session(path: str, payload: dict, settings: Settings, session: AsyncSession) -> SessionOut:
    try:
        reply = await neon_auth_call(settings, path, body=payload)
    except Exception as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in service unavailable") from exc
    user = (reply.data or {}).get("user")
    token = reply.token or (reply.data or {}).get("token")
    if reply.status != 200 or not user or not token:
        message = (reply.data or {}).get("message") or "Sign-in failed"
        code = reply.status if 400 <= reply.status < 500 else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(code, message)
    found = AuthUser(id=str(user["id"]), email=user.get("email"), name=user.get("name"))
    remember_session(token, found)
    await ensure_profile(session, found)
    return SessionOut(token=token, user=SessionUser(id=found.id, email=found.email, name=found.name))


@router.post("/sign-in", response_model=SessionOut)
async def sign_in(
    body: Credentials,
    settings: Settings = Depends(get_settings),
    session: AsyncSession = Depends(get_session),
):
    _require_neon(settings)
    payload = {"email": body.email.lower(), "password": body.password}
    return await _start_session("/sign-in/email", payload, settings, session)


@router.post("/sign-up", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
async def sign_up(
    body: Credentials,
    settings: Settings = Depends(get_settings),
    session: AsyncSession = Depends(get_session),
):
    _require_neon(settings)
    if not settings.signup_open:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sign-up is closed")
    email = body.email.lower()
    payload = {"email": email, "password": body.password, "name": (body.name or email.split("@")[0]).strip()}
    return await _start_session("/sign-up/email", payload, settings, session)


@router.post("/sign-out", status_code=status.HTTP_204_NO_CONTENT)
async def sign_out(
    authorization: str | None = Header(default=None), settings: Settings = Depends(get_settings)
):
    _require_neon(settings)
    token = bearer(authorization)
    forget_session(token)
    with contextlib.suppress(Exception):  # signing out locally is what matters
        await neon_auth_call(settings, "/sign-out", body={}, token=token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=SessionUser)
async def who_am_i(
    authorization: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
):
    if settings.auth_mode == "demo":
        return SessionUser(id=settings.demo_user_id, email=None, name=None)
    if settings.auth_mode == "jwt":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Use your identity provider for account details")
    user = await user_from_session(bearer(authorization), settings)
    return SessionUser(id=user.id, email=user.email, name=user.name)
