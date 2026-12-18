# Education Template — Normal Edition

Reusable commercial education platform for private schools, secondary schools, institutes, academies, and colleges.

> **Status:** Release Hardening V1 is in progress (`RELEASE-HARDENING-PLAN.md`). Hardening gates and operations documentation are in place. The release candidate is **NOT READY** — mandatory remote CI evidence is outstanding. See [`docs/release-process.md`](docs/release-process.md).

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, React Router 7, TanStack Query, i18next |
| Backend | Node.js, TypeScript, Fastify |
| Database | PostgreSQL (local verified runtime 18.x), schema/migrations/seeds via Drizzle ORM |
| Shared contracts | Zod schemas and types (`packages/shared`) |
| Authentication | Supabase-hosted auth by default; local development auth (`AUTH_MODE=local` / `VITE_AUTH_MODE=local`) with a persona allowlist and loopback-only login |
| Package manager | pnpm workspaces — Node pinned by `.nvmrc` (`24.16.0`), pnpm pinned by `packageManager` (`9.15.4`) |
| CI | GitHub Actions — `.github/workflows/ci.yml` |

## Repository Structure

```
education-template/
├── apps/
│   ├── web/                 # React frontend (Vite)
│   └── api/                 # Fastify backend (modular monolith)
├── packages/
│   ├── shared/              # Shared Zod schemas and types
│   └── database/            # Drizzle schema, migrations, seeds, migration runner
├── docs/                    # Operator documentation (index: docs/README.md)
├── scripts/
│   ├── lib/local-common.mjs    # Shared helpers for the local orchestration scripts
│   ├── local-bootstrap.mjs     # pnpm local:bootstrap — one-shot dev environment setup
│   ├── local-dev.mjs           # pnpm local:dev — API + web with readiness waits + teardown
│   ├── local-smoke.mjs         # pnpm local:smoke — local runtime smoke checks
│   ├── local-verify.mjs        # pnpm local:verify — local foundation verification gate
│   └── smoke.mjs               # Read-only post-deployment smoke check
├── .github/workflows/ci.yml # CI: static gates + API → DB → WEB suites
└── package.json             # Root workspace and canonical gate commands
```

## Prerequisites

- **Node.js**: `engines` requires `>=20`; the verified runtime is pinned in [`.nvmrc`](.nvmrc) (`24.16.0`).
- **pnpm**: `engines` requires `>=9`; the exact version is pinned by `packageManager` (`9.15.4`) and enforced through Corepack — run `corepack enable` once.
- **PostgreSQL**: required for migrations and the database suite. Never point test variables at a shared or production database.

## Setup

```bash
pnpm install            # CI uses: pnpm install --frozen-lockfile
cp .env.example .env    # then fill in the values for your environment
                        # (AUTH_LOCAL_JWT_SECRET is mandatory — generator in .env.example)
pnpm local:bootstrap    # build shared and database packages, prepare/migrate/seed the dev DB, seed demo data
pnpm local:dev          # run API + web together with readiness checks (see Development)
pnpm local:verify       # verification gate: env contract, seeds, migration idempotency, API
pnpm test               # prepares the isolated test DB, then API → DB → web
```

Individual steps remain available: `pnpm local:env:check`, `pnpm local:db:prepare`,
`pnpm test:prepare`, `pnpm db:seed:system`, `pnpm db:seed:demo`.

Notes:

- The root `.env` is the canonical **local** environment file (git-ignored, never a production mechanism). The API fills missing keys from it before validating configuration, so the process environment always wins and a missing file is not an error (production ships none). The database CLIs resolve it from their own module location, and the web build reads it through `envDir` exposing only `VITE_`-prefixed keys.
- The local contract is **split by database**: `DATABASE_URL` is the development target, `TEST_DATABASE_URL` + `DB_TEST_CONFIRMATION=development` are the test target. `pnpm local:env:check` fails closed unless both are present, loopback-local, non-production, and resolve to **different** databases.
- Database test suites are guarded: they require `TEST_DATABASE_URL` plus `DB_TEST_CONFIRMATION=development` and **throw** when either is missing or when the test target equals the development target. Set them only against a disposable development database.
- `pnpm test` first prepares only the test target: it creates the database if needed, applies migrations, and seeds system roles/permissions. This step is idempotent and does not wipe data or seed demo tenants.
- Local development auth ships enabled: `AUTH_MODE=local` + `VITE_AUTH_MODE=local` with a mandatory `AUTH_LOCAL_JWT_SECRET` (≥ 32 characters, no built-in default) and no Supabase keys required. See **Local Development Authentication** below.
- The full environment contract (production rules, defaults, key readers) is in [`docs/deployment.md`](docs/deployment.md) section 2; [.env.example](.env.example) documents every key with non-secret samples.

## Development

```bash
pnpm local:dev      # recommended: API + web with startup preflight and readiness waits
pnpm dev            # alternative: frontend + backend together (parallel)
pnpm dev:web        # frontend only  -> http://localhost:5173
pnpm dev:api        # backend only   -> http://localhost:3001
```

`pnpm local:dev` validates the local environment contract first, then starts both
apps, waits until the API health endpoint and the web server respond, prints the
reachable URLs, and tears the whole tree down on Ctrl+C. The frontend dev server
proxies `/api` requests to `http://localhost:3001`.

## Local Development Authentication

Local-first development runs without any hosted identity provider:

- **API** (`AUTH_MODE=local`): registers `POST /api/v1/auth/local/login|logout|refresh`
  and `GET /api/v1/auth/local/me`. Fail-closed rules: loopback callers only,
  published personas only, production mode rejected at startup, and
  `AUTH_LOCAL_JWT_SECRET` (≥ 32 characters) mandatory — never a built-in default.
- **Web** (`VITE_AUTH_MODE=local`): the login page becomes a persona picker —
  no password field and no password recovery (both are hosted-provider
  features). The shared dev password is `local-dev`.
- **Personas** live in `packages/shared/src/local-personas.ts`; the API, the
  demo seed (`pnpm db:seed:demo`) and the web picker read the same list, so
  they cannot drift apart.
- **No cross-provider fallback**: a local token is never verified by the
  hosted pipeline and a hosted token is never verified by the local one.
- Token transport is unchanged: `Authorization: Bearer <jwt>` through the same
  API client in both modes.

## Command Catalog

All commands run from the repository root (names match the root `package.json` scripts):

| Command | What it does |
|---|---|
| `pnpm run build:packages` | Build shared and database packages in dependency order (required on a clean checkout) |
| `pnpm run typecheck` | Build internal dependencies, then typecheck all workspaces |
| `pnpm run lint` | ESLint across all workspaces |
| `pnpm run build` | Build `shared` and `database` first, then API + web |
| `pnpm test` | **Canonical gate**: API suite → database suite → web suite, strictly in that order |
| `pnpm run db:check` | Drizzle schema consistency check |
| `pnpm run db:generate` | Generate migrations from schema drift (must produce nothing in a clean tree) |
| `pnpm run db:migrate` | Apply pending migrations to the configured database (single explicit step; exit-code contract in `docs/deployment.md`) |
| `pnpm run db:seed:system` | Idempotent canonical system seed (maintenance action, not a deploy step) |
| `pnpm run db:seed:demo` | Deterministic, idempotent demo universe (personas, institution, academics, timetable, coursework) |
| `pnpm run db:test` | Database suite (requires the two safety-guard variables above) |
| `pnpm local:bootstrap` | One-shot local environment setup: build shared and database → env check → migrate → system seed → demo seed |
| `pnpm local:dev` | Local dev runtime: preflight, API + web, readiness waits, URL banner, tree teardown |
| `pnpm local:smoke` | Local runtime smoke: health, auth (local login/me/refresh), representative reads |
| `pnpm local:verify` | Local foundation gate: env contract, script syntax, frozen seed counts, migration idempotency, live API checks |
| `pnpm run clean` | Remove build output (`dist/`) |

CI runs the same gates on every push and pull request — see [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (static job: typecheck, lint, build, schema checks; tests job: API → DB → web against an ephemeral `postgres:18` service). Run counts are intentionally not embedded here; recorded baselines live in the phase closure reports.

## Health Endpoints

Once the API is running:

```
GET http://localhost:3001/api/v1/health       → 200 {"status":"ok","timestamp":...,"version":"0.1.0"}   (liveness, no DB dependency)
GET http://localhost:3001/api/v1/health/ready → 200 {"status":"ready","timestamp":...} or 503 {"status":"unavailable",...}   (readiness, bounded SELECT 1)
```

## Post-Deployment Smoke Check

```bash
SMOKE_API_BASE_URL=https://<api-host>/api/v1   # required
SMOKE_WEB_URL=https://<web-host>               # optional
node scripts/smoke.mjs
```

Read-only (`GET` requests only; no credentials, no writes, no database access). Exit `0` = pass, exit `1` = a named check failed. Details: [`docs/deployment.md`](docs/deployment.md) section 7.

## Documentation

Documentation index: [`docs/README.md`](docs/README.md)

| Document | Purpose |
|---|---|
| [`docs/deployment.md`](docs/deployment.md) | Topology, environment contract, migration workflow, health checks, headers, smoke |
| [`docs/database-backup-restore.md`](docs/database-backup-restore.md) | Backup, restore drill, verification sentinels |
| [`docs/rollback.md`](docs/rollback.md) | App rollback, database forward-fix, smoke re-gate |
| [`docs/release-checklist.md`](docs/release-checklist.md) | Ordered release gates, audit disposition, version/build policy |
| [`docs/release-process.md`](docs/release-process.md) | How a release moves from gates to a release candidate |
| [`RELEASE-HARDENING-PLAN.md`](RELEASE-HARDENING-PLAN.md) | Approved plan — phase contracts, decisions, hard stops |

## Implementation Status

| Area | Status |
|---|---|
| Monorepo, TypeScript strict mode, ESLint | Configured |
| Fastify API shell + health/readiness endpoints | Implemented |
| React app shell, TanStack Query, Tailwind CSS, API client | Implemented |
| Authentication (Supabase-hosted + local development provider) and authorization (RBAC permissions/role mappings) | Implemented |
| PostgreSQL schema, migrations, database test suite | Implemented |
| Business domains: academics, timetable, assessments, grades, assignments, attendance, announcements, notifications, reports, content, audit log, localization, Platform Admin | Implemented |
| CI pipeline | Implemented — remote run evidence outstanding (open release gate) |
| Rate limiting, metrics/error-tracking SDK, CSP enforcement | Deferred by documented plan decisions |
| Hosting, TLS, backup schedule/retention, monitoring provider | Operator decisions — not selected |
"# EductionPlatform" 
"# EductionPlatform" 
