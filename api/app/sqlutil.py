"""Split a SQL script into statements (asyncpg runs one statement per call)."""

from pathlib import Path

SQL_DIR = Path(__file__).resolve().parent / "sql"
MIGRATIONS_SQL_DIR = Path(__file__).resolve().parent.parent / "migrations" / "sql"


def split_sql(script: str) -> list[str]:
    statements: list[str] = []
    buf: list[str] = []
    in_quote = False
    i = 0
    while i < len(script):
        ch = script[i]
        if not in_quote and script.startswith("--", i):
            end = script.find("\n", i)
            i = len(script) if end == -1 else end
            continue
        if ch == "'":
            in_quote = not in_quote  # '' inside a string toggles twice, which is what we want
        if ch == ";" and not in_quote:
            stmt = "".join(buf).strip()
            if stmt:
                statements.append(stmt)
            buf = []
        else:
            buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        statements.append(tail)
    return statements
