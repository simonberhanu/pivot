"""Load the demo data: `uv run python -m app.seed` (replaces only the demo user's rows)."""

import asyncio

from sqlalchemy import text

from .db import dispose_engine, get_engine
from .sqlutil import SQL_DIR, split_sql


async def seed() -> None:
    statements = split_sql((SQL_DIR / "seed.sql").read_text())
    async with get_engine().begin() as conn:
        for stmt in statements:
            await conn.execute(text(stmt))
    await dispose_engine()


if __name__ == "__main__":
    asyncio.run(seed())
    print("Seeded demo data for user 'demo-user'.")
