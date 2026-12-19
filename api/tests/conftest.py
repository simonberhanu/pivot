import os

os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/pivot_test")
os.environ["AUTH_JWKS_URL"] = ""

import httpx  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.db import get_engine  # noqa: E402
from app.main import app  # noqa: E402
from app.sqlutil import MIGRATIONS_SQL_DIR, SQL_DIR, split_sql  # noqa: E402

SCHEMA = split_sql((MIGRATIONS_SQL_DIR / "0001_initial.sql").read_text())
SEED = split_sql((SQL_DIR / "seed.sql").read_text())


@pytest.fixture(scope="session", autouse=True)
async def schema():
    async with get_engine().begin() as conn:
        await conn.execute(text("drop schema public cascade"))
        await conn.execute(text("create schema public"))
        for stmt in SCHEMA:
            await conn.execute(text(stmt))
    yield


@pytest.fixture(autouse=True)
async def seeded(schema):
    async with get_engine().begin() as conn:
        await conn.execute(text("delete from profiles where id <> 'demo-user'"))
        for stmt in SEED:
            await conn.execute(text(stmt))
    yield


@pytest.fixture
async def client():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test/api") as c:
        yield c


HALCYON = "20000000-0000-0000-0000-000000000001"
NORTHWIND = "20000000-0000-0000-0000-000000000003"
LUMEN = "20000000-0000-0000-0000-000000000004"
BRIGHTLINE_SAVED = "20000000-0000-0000-0000-000000000007"
