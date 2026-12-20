# Pivot

A crisp, mobile-first job search companion: track every application through **Saved → Applied → Interview → Offer**, find roles at companies you follow, and plan prep and follow-ups.

| Pipeline | Role drawer | Finder | Planner |
|---|---|---|---|
| Stage pills with counts, grouped cards with badges and progress, Upcoming checklist | Stage stepper, next interview, offer, notes, job description, contacts, reminders | Import any job link, follow companies' Greenhouse / Lever / Ashby boards, save leads | 7-day strip, tasks and interviews by day, filters by type |

Six themes ship out of the box: **Neon Cobalt** (default), Synthwave, Signal, Acid, Dark and Light (Profile → Theme).

## Stack

```
web/  Vue 3 + Vite + TypeScript PWA     Pinia (UI state) · TanStack Query (server state)
 │      types generated from the API's OpenAPI schema
 ▼  JSON over HTTPS (/api)
api/  FastAPI (async) + SQLAlchemy 2 + asyncpg · Pydantic v2 · Alembic
 ▼
Neon Postgres + Neon Auth   project "pivot": branch main (schema) · branch dev (schema + demo data)
```

Key decisions:

- **One call for the home screen.** `GET /api/pipeline` returns stage counts, grouped cards and the upcoming checklist.
- **The drawer is a route.** `/pipeline/role/:id` (also under `/finder` and `/planner`) opens the role as a bottom sheet over the current tab, so links and the back button work.
- **Tasks and reminders are one table.** The Upcoming card, the Planner and the drawer's Reminders tab read the same rows. Interviews show on the Planner as events.
- **Stage changes go through one service** (`api/app/services/stages.py`): it records `stage_events` (the stepper's dates), adds a follow-up task when a role moves to Applied (after the profile's follow-up days), drops it when the role moves on, creates the offer row on Offer, and adds a Deadline task for the offer's respond-by date. Scheduling an interview moves a Saved/Applied role to Interview.
- **Times are shown and entered in the profile's time zone**, not the device's.
- **Finder** imports a pasted link by reading the page's schema.org `JobPosting` JSON-LD (falls back to OpenGraph), with an SSRF guard (http/https only, public addresses only, capped size and redirects). Followed companies' open roles come from the public Greenhouse, Lever and Ashby job-board APIs on **Refresh**.
- **Sign-in uses Neon Auth**, through the API: the app posts email and password to `/api/auth/sign-in` or `/api/auth/sign-up`, the API calls Neon Auth server-side and returns the session token, and the app sends it as `Authorization: Bearer`. Doing it server-side keeps sign-in working on iPhone, where Safari blocks Neon Auth's third-party cookie (same approach as hoops). Every query is scoped by `user_id`. Auth mode follows the API's settings:
  - `NEON_AUTH_BASE_URL` set → Neon Auth (production).
  - `AUTH_JWKS_URL` set → any JWT issuer; the token's `sub` is the user id.
  - neither → single-user mode as `DEMO_USER_ID` (local development, no sign-in screen).
  - `SIGNUP_OPEN=false` closes sign-up once your account exists.

## Run it locally

Prerequisites: Python 3.12+, [uv](https://docs.astral.sh/uv/), Node 22, and a Postgres 16+ (local, Docker, or a Neon branch).

```bash
# API
cd api
cp .env.example .env          # point DATABASE_URL at your database
uv sync
uv run alembic upgrade head   # creates the schema
uv run python -m app.seed     # optional: demo data for user "demo-user"
uv run uvicorn app.main:app --reload --port 8000
```

```bash
# Web (second terminal)
cd web
npm install
npm run dev                   # http://localhost:5173, proxies /api to :8000
```

API docs: http://localhost:8000/docs

### Using Neon

In the Neon console open project **pivot** → **Connect**, pick the branch (`dev` has demo data, `main` is empty) and database `pivot`, then put:

- the **pooled** connection string (host contains `-pooler`) in `DATABASE_URL`
- the **direct** connection string in `MIGRATION_DATABASE_URL` (used by Alembic)

libpq-style `?sslmode=require&channel_binding=require` URLs work as-is; `app/config.py` translates them for asyncpg and disables asyncpg's statement cache behind the pooler. Both branches are already at schema version `0001`.

## Deploy

Neon is ready: project **pivot** has the schema on `main` (production) and `dev` (demo data), and Neon Auth is enabled on both with `https://simonberhanu.github.io` as a trusted origin.

**API** (FastAPI, any container host; Neon Functions only run Node.js, so not there). With Render:

1. Render → **New → Blueprint** → pick `simonberhanu/pivot`. It reads `render.yaml`.
2. Paste the Neon `main` branch connection strings into `DATABASE_URL` (pooled) and `MIGRATION_DATABASE_URL` (direct). `NEON_AUTH_BASE_URL` and `CORS_ORIGINS` are filled in.
3. Deploy. Check `https://<your-service>.onrender.com/api/health` answers `{"ok":true}`.

`api/Dockerfile` works the same on Fly.io, Railway or Cloud Run.

**Web** (GitHub Pages, `.github/workflows/deploy-web.yml`):

1. GitHub → repo **Settings → Pages → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables**: add `PIVOT_API_URL` = your API URL ending in `/api`.
3. Re-run the **Deploy web to GitHub Pages** workflow (or push to `web/`). The app is served at https://simonberhanu.github.io/pivot/.

## Tests

```bash
cd api && uv run pytest -q        # needs Postgres; defaults to postgresql://postgres@localhost:5432/pivot_test
cd web && npm test && npm run typecheck
```

The API tests rebuild the schema in the test database and reseed before each test. CI (`.github/workflows/ci.yml`) runs both suites, lint, and checks that `api/openapi.json` and `web/src/api/schema.d.ts` are regenerated after API changes:

```bash
cd api && uv run python scripts/dump_openapi.py && cd ../web && npm run gen:api
```

## Layout

```
api/
  app/
    main.py config.py db.py auth.py models.py schemas.py sqlutil.py seed.py
    routers/    applications · items (notes, interviews) · tasks (+ planner) · finder (+ companies) · misc (me, pipeline, contacts, search)
    services/   pipeline · planner · stages · importer · ats · common
    sql/seed.sql
  migrations/   Alembic; 0001 runs migrations/sql/0001_initial.sql
  tests/
web/
  src/
    api/        client.ts · queries.ts (TanStack Query hooks) · types.ts · schema.d.ts (generated)
    components/ ui/ (logo, bottom sheet, progress, markdown) · layout/ · pipeline/ · role/ · finder/
    views/      Pipeline · Finder · Planner · Profile · RoleSheet · NewRoleSheet · SearchSheet
    stores/ui.ts  lib/ (format, stages, time zone, debounce)  styles/ (tokens.css, base.css)
```

## Not in the MVP yet

Email/push reminders (needs a scheduler), calendar sync, drag-to-reorder within a stage, offer comparison, résumé tailoring, analytics, password reset and Google sign-in.
