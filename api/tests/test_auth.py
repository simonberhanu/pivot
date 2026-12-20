"""Neon Auth mode against a fake Neon Auth (Better Auth) server."""

import json
import secrets

import httpx
import pytest

from app.auth import SESSION_COOKIE, set_auth_transport
from app.config import Settings, get_settings
from app.main import app

from .conftest import HALCYON

AUTH = "https://auth.test/pivot/auth"


class FakeNeonAuth:
    def __init__(self):
        self.users: dict[str, dict] = {}
        self.sessions: dict[str, str] = {}
        self.origins: list[str] = []

    def _session(self, user):
        token = secrets.token_hex(8) + ".sig"
        self.sessions[token] = user["id"]
        cookie = f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; Secure; SameSite=None"
        body = {"token": token.split(".")[0], "user": {k: user[k] for k in ("id", "email", "name")}}
        return httpx.Response(200, json=body, headers={"set-cookie": cookie})

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.origins.append(request.headers.get("origin"))
        path = request.url.path.removeprefix("/pivot/auth")
        body = json.loads(request.content or b"{}")
        cookie = request.headers.get("cookie", "")
        token = cookie.split("=", 1)[1] if cookie.startswith(SESSION_COOKIE + "=") else None
        if path == "/sign-up/email":
            if body["email"] in self.users:
                return httpx.Response(422, json={"message": "User already exists"})
            user = {"id": f"user_{len(self.users) + 1}", **body}
            self.users[body["email"]] = user
            return self._session(user)
        if path == "/sign-in/email":
            user = self.users.get(body["email"])
            if not user or user["password"] != body["password"]:
                return httpx.Response(401, json={"message": "Invalid email or password"})
            return self._session(user)
        if path == "/get-session":
            uid = self.sessions.get(token)
            user = next((u for u in self.users.values() if u["id"] == uid), None)
            return httpx.Response(
                200,
                json={"user": {"id": uid, "email": user["email"], "name": user["name"]}} if user else None,
            )
        if path == "/sign-out":
            self.sessions.pop(token, None)
            return httpx.Response(200, json={"success": True})
        return httpx.Response(404)


@pytest.fixture
def fake_auth():
    fake = FakeNeonAuth()
    set_auth_transport(httpx.MockTransport(fake))
    app.dependency_overrides[get_settings] = lambda: Settings(
        neon_auth_base_url=AUTH, cors_origins="https://simonberhanu.github.io"
    )
    yield fake
    app.dependency_overrides.clear()
    set_auth_transport(None)


async def test_demo_mode_reports_itself(client):
    assert (await client.get("/auth/config")).json() == {"mode": "demo", "signup_open": True}
    assert (
        await client.post("/auth/sign-in", json={"email": "a@b.co", "password": "x" * 8})
    ).status_code == 404


async def test_sign_up_then_use_the_api(client, fake_auth):
    assert (await client.get("/auth/config")).json()["mode"] == "neon"
    r = await client.post(
        "/auth/sign-up", json={"email": "Sam@Example.com", "password": "correct-horse", "name": "Sam"}
    )
    assert r.status_code == 201, r.text
    token = r.json()["token"]
    assert token.endswith(".sig")  # the cookie value, not the bare token
    assert r.json()["user"]["email"] == "sam@example.com"
    assert fake_auth.origins[-1] == "https://simonberhanu.github.io"

    h = {"Authorization": f"Bearer {token}"}
    pipe = (await client.get("/pipeline", headers=h)).json()
    assert pipe["counts"] == {"saved": 0, "applied": 0, "interview": 0, "offer": 0, "closed": 0}
    me = (await client.get("/me", headers=h)).json()
    assert me["id"] == "user_1" and me["display_name"] == "Sam"

    created = await client.post(
        "/applications", headers=h, json={"title": "Designer", "company_name": "Acme"}
    )
    assert created.status_code == 201
    # No token, no data; and the demo user's roles stay invisible to this user.
    assert (await client.get(f"/applications/{created.json()['id']}")).status_code == 401
    assert (await client.get(f"/applications/{HALCYON}", headers=h)).status_code == 404


async def test_requests_need_a_valid_session(client, fake_auth):
    assert (await client.get("/pipeline")).status_code == 401
    assert (await client.get("/pipeline", headers={"Authorization": "Bearer nope"})).status_code == 401


async def test_wrong_password_and_duplicate_sign_up(client, fake_auth):
    body = {"email": "a@b.co", "password": "password-1"}
    assert (await client.post("/auth/sign-up", json=body)).status_code == 201
    assert (await client.post("/auth/sign-up", json=body)).json()["detail"] == "User already exists"
    bad = await client.post("/auth/sign-in", json={**body, "password": "password-2"})
    assert bad.status_code == 401 and bad.json()["detail"] == "Invalid email or password"
    assert (
        await client.post("/auth/sign-in", json={"email": "a@b.co", "password": "short"})
    ).status_code == 422


async def test_sign_out_ends_the_session(client, fake_auth):
    token = (await client.post("/auth/sign-up", json={"email": "c@d.co", "password": "password-1"})).json()[
        "token"
    ]
    h = {"Authorization": f"Bearer {token}"}
    assert (await client.get("/auth/me", headers=h)).json()["email"] == "c@d.co"
    assert (await client.post("/auth/sign-out", headers=h)).status_code == 204
    assert (await client.get("/pipeline", headers=h)).status_code == 401


async def test_sign_up_can_be_closed(client, fake_auth):
    app.dependency_overrides[get_settings] = lambda: Settings(neon_auth_base_url=AUTH, signup_open=False)
    r = await client.post("/auth/sign-up", json={"email": "e@f.co", "password": "password-1"})
    assert r.status_code == 403
