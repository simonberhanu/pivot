"""Initial schema (migrations/sql/0001_initial.sql).

Revision ID: 0001
Revises:
Create Date: 2026-12-19
"""

from alembic import op

from app.sqlutil import MIGRATIONS_SQL_DIR, split_sql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

TABLES = [
    "job_leads",
    "tasks",
    "notes",
    "application_contacts",
    "contacts",
    "offers",
    "interviews",
    "stage_events",
    "applications",
    "companies",
    "profiles",
]


def upgrade() -> None:
    for stmt in split_sql((MIGRATIONS_SQL_DIR / "0001_initial.sql").read_text()):
        op.execute(stmt)


def downgrade() -> None:
    for table in TABLES:
        op.execute(f"drop table if exists {table} cascade")
