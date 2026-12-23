# Pivot

A crisp job search companion for phone and desktop: track every application through **Saved → Applied → Interview → Offer**, find roles at companies you follow, and plan prep and follow-ups.

**App:** https://simonberhanu.github.io/pivot/ · **API:** `https://br-still-resonance-bm6nd7lc-api.compute.c-18.us-east-1.aws.neon.tech/api`

| Pipeline | Role detail | Finder | Planner |
|---|---|---|---|
| Stage pills with counts, cards with badges and progress, Upcoming checklist. On desktop the stages are columns. | Stage stepper, next interview, offer, notes, job description, contacts, reminders. A bottom sheet on phones, a side panel on desktop. | Search live remote jobs through Himalayas, import any job link (LinkedIn included), search on LinkedIn, follow companies' Greenhouse / Lever / Ashby boards, save leads. | 7-day strip, tasks and interviews by day, filters by type. |

Sign in with email and password (Neon Auth). Appearance: System / Dark / Light, plus a dark style: Neon Cobalt (default), Synthwave, Signal, Acid or Classic.

## Stack

```
web/  Vue 3 + Vite + TypeScript PWA → GitHub Pages
        Pinia (UI state) · TanStack Query (server state) · types imported from api/src/contract.ts
 │  JSON over HTTPS, Authorization: Bearer <Neon Auth session token>
 ▼
api/  TypeScript on a Neon Function (Node.js 24): Hono routing · Valibot validation
        SQL over HTTPS to Postgres (no driver in production) · node-postgres locally
 ▼
Neon project "pivot": Postgres + Neon Auth
        branch main: production (schema only)   branch dev: schema + demo data
```

Why this shape: the API runs next to the database on Neon, so there is no server to manage, no extra hosting account and no cold-start sleep. Neon injects `DATABASE_URL` and `NEON_AUTH_BASE_URL` into the function. (The first version used FastAPI; Neon Functions only run Node.js, so the API moved to TypeScript with the same endpoints, data model and tests.)

Key decisions:

- **One call for the home screen.** `GET /api/pipeline` returns stage counts, grouped cards and the upcoming checklist.
- **Postgres builds the JSON.** Every query returns `json_agg(...)`, so both executors (HTTPS in the function, node-postgres locally) produce identical results (`api/src/db.ts`).
- **The drawer is a route.** `/pipeline/role/:id` (also under `/finder` and `/planner`) opens the role over the current tab, so links and the back button work.
- **Tasks and reminders are one table.** The Upcoming card, the Planner and the drawer's Reminders tab read the same rows; interviews show on the Planner as events.
- **Stage changes go through one service** (`api/src/services/stages.ts`): it records `stage_events` (the stepper's dates), adds a follow-up when a role moves to Applied (after the profile's follow-up days), drops it when the role moves on, creates the offer on Offer and adds a Deadline task for its respond-by date. Scheduling an interview moves a Saved/Applied role to Interview.
- **Times are shown and entered in the profile's time zone** (set from the browser at sign-up, editable in Profile).
- **Sign-in goes through the API.** The app posts email and password to `/api/auth/sign-in` or `/sign-up`; the API calls Neon Auth server-side and returns the session token, which the app sends as `Authorization: Bearer`. That keeps working on iPhone, where Safari blocks Neon Auth's third-party cookie (the same approach as hoops). Every query is scoped by the user's id. `SIGNUP_OPEN=false` closes sign-up. Without `NEON_AUTH_BASE_URL` the API runs single-user as `DEMO_USER_ID` (local development).
- **Live job search** uses [Himalayas](https://himalayas.app/docs/remote-jobs-api)' public remote-jobs API, which needs no key. Its terms require crediting Himalayas and applying through its links, and forbid passing the jobs on to other boards. Himalayas can't filter by pay or date, so the API does that itself, reading at most three pages per request. Saving a job fetches it again from Himalayas for the full description.
- **Finder** imports a pasted link by reading the page's schema.org `JobPosting` JSON-LD (falls back to OpenGraph), with an SSRF guard (http/https, public addresses only, capped size and redirects). Followed companies' open roles come from the public Greenhouse, Lever and Ashby job-board APIs on **Refresh**.
- **LinkedIn** has no public job-search API and its terms rule out scraping, so Pivot never crawls it. A pasted LinkedIn job link is cleaned to `/jobs/view/<id>` and that one page is requested once, under Pivot's own user agent. If LinkedIn declines (login wall, block, closed job), the app opens a form where the person can paste the job page's copied text, which `web/src/lib/jobText.ts` turns into fields. In practice LinkedIn answers servers with 429, so expect the form. "Search jobs on LinkedIn" opens LinkedIn's own search with Finder's text, work mode and date filters. On Android, the installed app appears in the share sheet (`share_target`).

## Run it locally

Prerequisites: Node 22+ and a Postgres 16+ (local or Docker).

```bash
cd api
cp .env.example .env        # DATABASE_URL points at local Postgres
npm install
npm run db:migrate          # creates the schema
npm run db:seed             # optional: demo data for user "demo-user"
npm run dev                 # http://localhost:8000/api
```

```bash
cd web
npm install
npm run dev                 # http://localhost:5173, proxies /api to :8000
```

With `NEON_AUTH_BASE_URL` empty there is no sign-in screen and you are the demo user.

## Deploy

**API** → Neon Function `api` on each branch:

```bash
cd api && npm run build     # dist/function.zip (about 25 KB)
```

Upload it with `neon functions deploy api --src dist/index.mjs --no-bundle` (Neon CLI) or the Neon API, on branch `main` for production or `dev` for testing. Config set on the function: `CORS_ORIGINS=https://simonberhanu.github.io,http://localhost:5173`, and `SIGNUP_OPEN` (`false` on `main` now that the owner account exists, `true` on `dev`). Schema changes: add `api/migrations/000N_*.sql` and run `npm run db:migrate` with the branch's direct connection string in `MIGRATION_DATABASE_URL`.

**Web** → GitHub Pages via `.github/workflows/deploy-web.yml` on every push to `web/`. One-time setup: repo **Settings → Pages → Source: GitHub Actions**. The workflow builds with the `main` API URL; set a repository variable `PIVOT_API_URL` to point it elsewhere.

## Tests

```bash
cd api && npm test          # 40 tests against Postgres (TEST_DATABASE_URL, default postgresql://postgres@localhost:5432/pivot_test)
cd web && npm test && npm run typecheck
```

API tests rebuild the schema and reseed before each test; auth tests run against a fake Neon Auth. CI (`.github/workflows/ci.yml`) runs type checks, both test suites and the function build.

## Layout

```
api/
  src/
    index.ts (Neon Function entry) · server.ts (local) · app.ts · config.ts · db.ts · db-pg.ts · auth.ts · validate.ts · contract.ts
    routes/     auth · applications · items (notes, interviews) · tasks (+ planner) · finder (+ companies) · jobs (live search) · misc (me, pipeline, contacts, search)
    services/   sql (shared JSON SELECTs) · common · stages · pipeline · planner · importer · linkedin · himalayas · ats · dates
  migrations/   0001_initial.sql · 0002_job_search.sql
  seed.sql · scripts/ (migrate, seed, build) · tests/
web/
  src/
    api/        client.ts · queries.ts (TanStack Query hooks) · types.ts (re-exports api/src/contract.ts)
    components/ ui/ (logo, sheet, progress, markdown) · layout/ (bottom bar / sidebar) · pipeline/ · role/ · finder/
    views/      Pipeline · Finder · Planner · Profile · SignIn · RoleSheet · NewRoleSheet · SearchSheet
    stores/     ui.ts (appearance, filters) · session.ts (sign-in)
    lib/        format, stages, time zone, media query, debounce · styles/ (tokens.css, base.css)
```

## Not in the MVP yet

Email/push reminders (Neon Function Triggers could run them), password reset, Google sign-in, calendar sync, drag-to-reorder, offer comparison and analytics.
