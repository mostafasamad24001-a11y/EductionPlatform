# RELEASE-HARDENING-PLAN.md — Release Hardening V1

## §1 Plan Identity and Status

- Plan: Release Hardening V1 (CI, runtime safety, operations, documentation).
- Mode: **PLAN ONLY** — this round inspects the repository and writes exactly one file (`RELEASE-HARDENING-PLAN.md`). No source, test, config, CI, documentation, migration, permission, or dependency files are created or modified in this round.
- Status: plan pending review. No phase of this plan has been implemented.
- Date: 2026-09-28.
- Repository: `C:\Users\Lenovo\OneDrive\Desktop\Mustafa\Education Platform` (pnpm monorepo, 4 workspaces), git remote `https://github.com/mustafasamadlol2-create/version6.git`, single commit `2f856c3`.
- Toolchain evidence: Node v24.16.0, pnpm 9.15.4 (`packageManager` field pins pnpm), `engines`: node `>=20`, pnpm `>=9`.

## §2 Entry-Gate Evidence

Entry gate read directly from `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md`:

- `NEXT SELECTED TARGET: RELEASE HARDENING V1` (L1133–L1134).
- `NEXT WORKFLOW: PLAN ONLY` (L1136–L1137).

Gate result: PASS — target and workflow match this task. No mismatch to report.

## §3 Authoritative Predecessor Records

All four required predecessor records were read in full this session (two directly, two via full-read extraction):

1. `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (811 lines) — Platform Admin V1 closed and verified; supplies the closed-domain list and the deferred matrix.
2. `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md` (1,151 lines) — authoritative roadmap audit; entry gate for this plan; §38.1 enumerates the hardening gap candidates this plan converts into phases.
3. `AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (1,410 lines) — Audit Log V1 closed and verified; audit domain remains frozen.
4. `PLATFORM-ADMIN-PLAN.md` (1,966 lines) — the plan format precedent (verdict block, structure map, final review line convention).

## §4 Current Verified Test Baseline (freshly re-run this session)

Executed sequentially in baseline order API → DB → WEB (runner: `%TEMP%\opencode\run_baseline.ps1`), all exit 0, `success=true`:

| Suite | Command | Result | Files | Suites |
|---|---|---|---|---|
| API | `pnpm --filter @education-template/api run test` | 1541/1541 pass | 110 | 491 |
| Database | `pnpm --filter @education-template/database run db:test` | 314/314 pass | 23 | 93 |
| Web | `pnpm --filter @education-template/web run test` | 1414/1414 pass | 106 | 399 |
| **TOTAL** | — | **3269/3269 pass** | **239** | **983** |

- Artifacts: `%TEMP%\opencode\rh_api.json`, `rh_db.json`, `rh_web.json`, `rh_*.log`, `rh_status.txt`.
- Known pre-existing flake (from predecessor records, not fixed in this plan): `content.concurrency.integration.test.ts` case C4. It passed in this session's baseline; policy for handling it is §76.
- Static gates re-confirmed this session: `db:check` → `Everything's fine`; `db:generate` → `No schema changes, nothing to migrate` (45 tables listed).

## §5 Migration Baseline

- Migration journal: **21 entries** (`packages/database/drizzle/meta/_journal.json`), latest `0020_neat_agent_brand`.
- `0021` is **ABSENT** — no migration directory, no journal entry (verified by path check and journal read).
- `packages/database/drizzle/` contains exactly 21 `.sql` files, matching the journal.
- RBAC seed data lives inside migrations `0007`, `0013`, `0019`, `0020` (INSERT statements into `permissions`/`role_permissions` verified) — a migrated database yields the seeded permission set without a separate seed step.
- `db:check` and `db:generate` both green this session → no pending schema drift.

## §6 Permission and Role-Mapping Baseline (live database, this session)

Queried against `TEST_DATABASE_URL` (database `education_grades_validation`, PostgreSQL 18.4):

- `permissions` = **29**, `role_permissions` = **55**.
- `roles` = 3 system roles: `student`, `teacher`, `admin`.
- Per-role mapping breakdown (from audit + arithmetic check): student **11** + teacher **18** + admin **26** = **55** ✓.
- `platform_administrators` = 0 rows in the test database (bootstrap is env-gated via `db:seed:platform-admin`, unchanged boundary).
- API-facing guard test `rbac.db.test.ts` asserts exactly 29 permissions and 55 mappings — any drift fails the frozen suite.

## §7 Closed-Domain Freeze

Release Hardening V1 must not reopen any closed domain. Frozen (out of this plan's write scope permanently):

- All 17 Platform Admin V1 + Audit Log V1 domains (routes, permission definitions, role mappings, audit schema/triggers, audit pagination/filtering, platform grant/revoke flows).
- The 13-row OUT/DEFERRED matrix from the Platform Admin closure report §5 (native apps, institution configuration, localization domain migration, and the remaining deferred rows) stays binding.
- Migration `0021`, new permissions, new role mappings, RLS, and audit-log semantic changes are prohibited (see §59, §60).
- The known runtime deviations recorded by Platform Admin V1 (HTTP-mocked identity in most route tests; lazy DB connection) remain as recorded facts — not "fix targets" of this plan.

## §8 Release Hardening V1 — Scope Statement

Convert the roadmap audit's confirmed gap candidates (§38.1 of `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md`) into an implementation-ready, phased plan covering exactly these capability groups:

1. Continuous integration and reproducible validation (no `.github/` exists today).
2. Production environment and origin safety (fail-closed CORS, centralized validation).
3. Runtime defensive basics (security headers, log redaction, error-disclosure locks, readiness probe, graceful shutdown hardening).
4. Deployment, migration, backup/rollback, and smoke-test operations (all absent today).
5. Documentation synchronization (README stale, `docs/` directory absent) and a release checklist.
6. Dependency-audit policy grounded in a live audit (not a blind zero-vulnerability demand).

## §9 Explicitly Out of Scope (this plan)

- Any product/feature work, UI changes, localization migration, institution configuration, native packaging, audit-log features.
- Database schema changes and migration `0021` — prohibited.
- Permission or role-mapping changes — prohibited (delta must remain `+0`/`+0`).
- Dependency upgrades or additions (projected delta `+0 production / +0 development`; see §58, §61).
- Rate limiting / new security packages / monitoring SDKs / RLS — classified, not installed (§18, §54–§57).
- Choosing a hosting or deployment provider, assigning an official build number, tagging a release (§81, §62).
- Fixing the pre-existing C4 flake (§76).
- Any claim that the system is production-ready (§63).

## §10 Round Constraints (absolute stops for this round)

- Create exactly one file: `RELEASE-HARDENING-PLAN.md`.
- No edits to source, tests, CI files, CORS/env configuration, README, `.env` files, deployment files, migrations, permissions, role mappings.
- No dependency installs, no migration generation, no build-number assignment.
- Stop after verification of this file (§86).

---

# PART A — REPOSITORY RELEASE-READINESS AUDIT (CURRENT STATE)

Every domain below records CURRENT EVIDENCE → CURRENT RISK → TARGET STATE → FILES → TEST GATE → SCOPE BOUNDARY, as required for plan items.

## §11 CI / Automated Validation Gates

- CURRENT EVIDENCE: `.github/` does not exist (directory scan). Git remote is GitHub (`github.com/mustafasamadlol2-create/version6.git`). No other CI config exists (no GitLab/Jenkins/Circle files anywhere in the tree). 520 tracked files, 317 dirty/total status entries at baseline.
- CURRENT RISK: the entire quality system depends on a human running local commands; nothing prevents a regression from being committed; the verified 3269-test baseline is unreproducible by outsiders.
- TARGET STATE: one GitHub Actions workflow (§44) running static gates plus the three verified test suites in the proven order against an ephemeral PostgreSQL 18 service (§45).
- FILES: new `.github/workflows/ci.yml` (P3); no existing file changes besides root `package.json` test script (§12).
- TEST GATE: workflow must reproduce the exact baseline commands (§44) green on a fresh clone.
- SCOPE BOUNDARY: CI defines validation only — it never deploys, never runs `db:migrate` against any shared database, never invokes platform-admin seed scripts.

## §12 Canonical Gate Commands and the Root Test Script

- CURRENT EVIDENCE: root `package.json` scripts: `test` = `pnpm --parallel -r run test` (workspace-parallel, which interleaves API and Web suites — the interference pattern behind the historical hook timeouts); `typecheck`/`lint`/`build` = parallel across workspaces (safe); `build` correctly orders shared first (`shared build && parallel -r build`). The database workspace `test` script is `vitest run --passWithNoTests` (default config), while the guarded live suite runs only via `db:test` (`--config vitest.config.db.ts`). Root `test` therefore does not express the verified gate (API → DB → WEB, `db:test`, sequential).
- CURRENT RISK: a developer or future CI author running the obvious root `pnpm test` gets a different, historically flaky, and DB-suite-skipping run than the verified baseline.
- TARGET STATE: root `test` becomes the serialized canonical gate: API → `db:test` → WEB (exact order of the green baseline runner).
- FILES: root `package.json` (P3 modification).
- TEST GATE: `pnpm test` at root completes green and runs all three suites (3269 tests) in order.
- SCOPE BOUNDARY: no workspace-level script renames; no test-framework changes; no reporter changes.

## §13 Production Environment Validation (API)

- CURRENT EVIDENCE: no centralized validation exists. Env reads found in production API sources (scan of `apps/` + `packages/`): `API_CORS_ORIGIN` (app.ts:131), `API_HOST`/`API_PORT` (server.ts:16–17, defaults `0.0.0.0`/`3001`), `SUPABASE_URL` (require-identity.ts, require-supabase-identity.ts, content-storage.adapter.ts:3), `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_STORAGE_BUCKET` (content-storage.adapter.ts:4–5, bucket default `"content"` at line 5), `DATABASE_URL` (validated by `parseDatabaseConfig` at `apps/api/src/lib/db/database.ts:30` — but lazily, on first DB use, not at startup), `DATABASE_MIGRATION_URL` (drizzle.config.ts, migrate.mjs — tooling only). `NODE_ENV` is not read anywhere. The server entry loads no `.env` file (no dotenv import in `server.ts`/`app.ts`); dotenv appears only in live-db tests and `audit-trigger-global-setup.ts`.
- CURRENT RISK: production can boot with a missing/invalid origin or Supabase key and fail per-request instead of at startup; error timing makes diagnosis hard; there is no single place defining which keys are required by mode.
- TARGET STATE: a focused env module (Zod — already an API dependency) that validates by mode: production = fail fast (missing/invalid key → startup error naming the key, never the value); development = current defaults preserved; test = neutral (no new required keys). Details: §38.
- FILES: new `apps/api/src/config/env.ts` + `env.test.ts` (P1); modified `apps/api/src/app.ts`, `apps/api/src/server.ts` (P1).
- TEST GATE: new env unit tests + full API suite; zero behavior change under test/development modes.
- SCOPE BOUNDARY: no dotenv addition to runtime, no dependency changes, no secret values in messages, no validation of seed-only keys.

## §14 Web Runtime Environment Contract

- CURRENT EVIDENCE: `apps/web/src/lib/api-client.ts:4` — `import.meta.env["VITE_API_BASE_URL"] ?? "http://localhost:3001/api/v1"` (production build silently falls back to localhost if the key is absent at build time). `apps/web/src/lib/supabase.ts` already implements the established pattern: centralized `validateEnvironment()` that throws naming `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` when missing. `apps/web/vitest.config.ts` injects all three `VITE_*` keys for tests. Local root `.env` contains only 3 lines (`TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION`, `DATABASE_URL`); no `.env` exists in `apps/web/` or `apps/api/`. `vite.config.ts` dev server: port 5173 with `/api` proxy to `localhost:3001`.
- CURRENT RISK: a production web build without `VITE_API_BASE_URL` deploys and points every API call at `http://localhost:3001` — a silent, late, confusing failure; two different env-handling philosophies coexist in the same app.
- TARGET STATE: base-URL resolution mirrors the supabase.ts boundary: value present → use it; dev mode → localhost fallback (developer experience unchanged); production mode → throw an error naming `VITE_API_BASE_URL` at module load, so a misconfigured build fails visibly at first boot, and the deployment doc lists it as a build-time input (§38).
- FILES: modified `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/api-client.test.ts` (P1).
- TEST GATE: existing api-client tests keep passing (vitest env unchanged); new cases cover the three resolution branches.
- SCOPE BOUNDARY: no build-time validation plugin (a missing key must not fail `vite build` in CI where secrets are absent); supabase validation untouched.

## §15 CORS / Origin Policy

- CURRENT EVIDENCE: `apps/api/src/app.ts:129–133` — `origin: process.env["API_CORS_ORIGIN"] ?? "http://localhost:5173"`, `credentials: true`, with source comment "Development only narrow origin. Production will need proper configuration." Root `.env` has no `API_CORS_ORIGIN`. The API authenticates with Bearer headers (no cookie auth; `parseBearerToken` in `apps/api/src/auth/bearer-parse.ts`).
- CURRENT RISK: **fail-open** — in production, an unset origin silently serves `http://localhost:5173`, producing either a broken app or an unintended allow-origin, depending on deployment; the code comment itself records the gap.
- TARGET STATE: production requires a valid `API_CORS_ORIGIN` (http/https URL) at startup — fail closed with an error naming the key; development keeps the localhost default; test mode unchanged. Multiple-origin parsing is not required by current single-origin architecture (recorded as non-goal). `credentials: true` semantics remain unchanged in V1 (zero behavior change; revisit only with a cookie-auth design). Contract details: §39.
- FILES: `apps/api/src/config/env.ts` (new, P1), `apps/api/src/app.ts` (P1), `env.test.ts` (new, P1).
- TEST GATE: unit tests for the three modes; integration test asserting `access-control-allow-origin` echo for an allowed origin via `app.inject` with an `Origin` header.
- SCOPE BOUNDARY: no CORS behavior change in development/test; no new dependency.

## §16 Security Headers

- CURRENT EVIDENCE: zero security-header machinery at any layer — 0 files reference helmet or set `X-Content-Type-Options`/`Referrer-Policy`/`X-Frame-Options`/CSP (source scan across `apps/` + `packages/`). API responses are JSON via Fastify; the web SPA is served by an unknown static host (no hosting config exists in the repo); `apps/web/index.html` has no CSP meta.
- CURRENT RISK: JSON API responses lack `nosniff` and frame/referrer protections; the SPA's hosting behavior is undocumented, so header posture is undefined at the edge too.
- TARGET STATE: API sets a minimal fixed header set on every response via a small Fastify hook (exact set in §40) with zero new dependencies; SPA edge headers (including HSTS) are documented as a hosting-provider responsibility in `docs/deployment.md` (§46), because TLS termination is unknown (§81).
- FILES: new `apps/api/src/plugins/security-headers.ts` + test (P2); modified `apps/api/src/app.ts` (P2); `docs/deployment.md` (P4).
- TEST GATE: header assertions on 200/400/404/500 responses via `app.inject`.
- SCOPE BOUNDARY: no `@fastify/helmet` install (justification in §54); no HSTS header from the app (TLS-terminating edge owns it); no CSP enforcement in V1 (§55).

## §17 Content-Security-Policy (web)

- CURRENT EVIDENCE: no CSP anywhere (no meta tag, no header config, no hosting files). `apps/web/index.html` contains one inline script (locale/RTL bootstrap reading `education-template:locale` from localStorage). Assets: local module script, local favicon `/vite.svg`, Tailwind CSS import; no third-party scripts or fonts in source. Runtime connections: same-origin `/api` (or absolute `VITE_API_BASE_URL`) and `https://*.supabase.co` (supabase-js auth/storage).
- CURRENT RISK: without CSP the SPA has no browser-enforced content injection barrier; but enforcing an untested CSP would break the inline bootstrap or Supabase connections.
- TARGET STATE: **deferred with a recorded compatibility plan** — target directive set documented (`default-src 'self'`; `script-src 'self'` plus the SHA-256 hash of the existing inline bootstrap script; `connect-src 'self' https://*.supabase.co` plus the API origin; `img-src 'self' data: blob:`; `frame-ancestors 'none'`), with an explicit pre-enforcement checklist (audit inline styles, evaluate `style-src-attr`, verify Supabase redirect flows). Enforcement requires a known hosting edge (§81) → operator decision, not implemented in V1.
- FILES: `docs/deployment.md` documents the target set + checklist (P4). No code changes.
- TEST GATE: none (no enforcement in V1) — the deployment doc receives a structure review in P5.
- SCOPE BOUNDARY: no CSP header/meta introduced; no risk of breaking `detectSessionInUrl` flows.

## §18 Rate Limiting / Abuse Surface

- CURRENT EVIDENCE: zero rate-limiting code (0 source matches). **Unauthenticated endpoint inventory** (full route scan): exactly one — `GET /api/v1/health` (no preHandler, no side effects). Every other route carries `requireIdentity` or `requireSupabaseIdentity` plus tenant/authorization/permission chains (route-file scan: account activation uses `requireSupabaseIdentity`; invitations require `requireIdentity + requireTenant + requireAuthorization + users.manage/memberships.manage`; platform admin uses `requireIdentity + requirePlatformAdmin`; the shared `handlers`/`base`/`manageBase` constants all begin with `requireIdentity`). Login/OTP/token issuance happens in Supabase-hosted auth, outside this API.
- CURRENT RISK: credential-stuffing against this API is not a meaningful surface (nothing unauthenticated accepts secrets); abuse of hosted login is Supabase-side. A global rate limiter would also sit on every request the 3269-test suite makes, endangering the frozen baseline (hook-timeout history).
- TARGET STATE: **deferred as a plan decision, not silently installed** — no rate limiting in V1. Revisit conditions recorded in §56 (a future unauthenticated mutation/credential endpoint appearing in-repo, or a provider-side requirement).
- FILES: none.
- TEST GATE: none.
- SCOPE BOUNDARY: no `@fastify/rate-limit` dependency; no proxy-level limiter assumed (proxy choice unknown, §81).

## §19 Logging

- CURRENT EVIDENCE: Fastify + pino defaults configured in `app.ts:57–60`: `level: "info"` (hardcoded), `requestIdHeader: "x-request-id"`, `genReqId` UUID; production code contains exactly 4 log calls total (`app.log.error(error)` in the error handler; `server.ts` listen/shutdown/failure lines). No `LOG_LEVEL` key exists (env scan). Seeds use `console` (CLI context, acceptable).
- CURRENT RISK: log level cannot be raised/lowered per environment without a code edit; log surface is small and good, but level control and redaction config are unowned (§20).
- TARGET STATE: `LOG_LEVEL` env key (default `info`, validated against the pino level set) flowing into the logger options; production logging otherwise unchanged.
- FILES: `apps/api/src/config/env.ts` (P1), `apps/api/src/lib/logger-options.ts` (new, P2 — extracted options object, see §20), `apps/api/src/app.ts` (P1/P2).
- TEST GATE: env unit test for level validation; logger-options unit test for structure.
- SCOPE BOUNDARY: no log aggregation/pipeline, no new logging dependency.

## §20 Sensitive-Data Redaction

- CURRENT EVIDENCE: no `redact` configuration on the Fastify logger. Fastify's built-in request logging emits method/url/remote-address (not headers), and production code never logs env values, tokens, or connection strings (only 4 log calls, none containing secrets; `parseDatabaseConfig` errors do not embed the URL). `bearer-parse.ts` is documented never to log token contents.
- CURRENT RISK: defense-in-depth gap — any future `app.log.debug(request)` or Fastify logger-level change would print `authorization`/`cookie` headers verbatim; no test locks the invariant.
- TARGET STATE: explicit pino redaction paths for `req.headers.authorization`, `req.headers.cookie`, `res.headers['set-cookie']` in a dedicated exported options module; unit test proves a logged request containing a Bearer token emits no token substring.
- FILES: new `apps/api/src/lib/logger-options.ts` + `logger-options.test.ts` (P2); modified `apps/api/src/app.ts` (P2).
- TEST GATE: redaction unit test (memory-stream pino instance) — deterministic, no network.
- SCOPE BOUNDARY: no change to log format/level semantics beyond redaction; no dependency.

## §21 Error Responses and Disclosure

- CURRENT EVIDENCE: `app.ts` error handler — `AppError` → its `code`/`message`/`statusCode`; `ZodError` → 400 with issue details; unknown → `{ success:false, error:{ code:"INTERNAL_ERROR", message:"Internal server error" } }`-style generic 500 (no stack, no error text). `MissingTokenError`/`InvalidTokenError` extend `UnauthorizedError` (401, `app-errors.ts:34/41`). `map-pg-error` converts DB errors to AppErrors; `app-errors.test.ts` + `map-pg-error.test.ts` exist.
- CURRENT RISK: the behavior is already safe, but no test asserts that a thrown unknown error never leaks its message/stack over the wire — a future handler edit could silently regress it.
- TARGET STATE: behavior unchanged; add a regression test locking: unknown error → 500 generic body without stack/message; Zod → 400 details; AppError passthrough; missing token → 401 with its code.
- FILES: new `apps/api/src/app.error-responses.test.ts` (P2).
- TEST GATE: the new test plus existing error suites.
- SCOPE BOUNDARY: no handler logic changes (existing behavior is the target behavior).

## §22 Observability / Error Visibility

- CURRENT EVIDENCE: structured pino logs with request IDs are the only telemetry (§19). 0 files reference prom-client, OpenTelemetry, Sentry, or any metrics/error-tracking SDK. No alerting configuration exists in-repo.
- CURRENT RISK: failures are visible only to whoever reads process output; there is no central error capture — but installing an SDK now would (a) invent a vendor choice and (b) add a production dependency, both prohibited for this plan.
- TARGET STATE: provider-neutral baseline only — structured logs + request IDs + readiness probe (§42) as the contract; a decision record for operators (§57) listing the integration points (Fastify `app.log` error hook, the existing error handler, the shutdown fatal path) without naming a vendor.
- FILES: `docs/deployment.md` carries the decision record (P4).
- TEST GATE: none (documentation reviewed in P5).
- SCOPE BOUNDARY: no SDK, no agent, no external service dependency in V1.

## §23 Health and Readiness

- CURRENT EVIDENCE: `GET /api/v1/health` (`health.routes.ts:11`) returns `{status:"ok", timestamp, version:"0.1.0"}` — process liveness only, no database check; `health.test.ts` asserts exactly that shape and version. No readiness/liveness distinction anywhere; no `/ready` route.
- CURRENT RISK: a load balancer or orchestrator using the only health route would route traffic to a process whose database connection is dead — reads/writes fail while health returns 200.
- TARGET STATE: keep `GET /api/v1/health` byte-identical (liveness, no external dependency — orchestrators may not couple liveness to the DB); add `GET /api/v1/health/ready` performing `SELECT 1` with a bounded timeout → 200 `{status:"ready"}` or 503 `{status:"unavailable"}` (contract in §42).
- FILES: modified `apps/api/src/modules/health/health.routes.ts` (P2); new `apps/api/src/modules/health/health.readiness.test.ts` (P2).
- TEST GATE: stubbed-check unit tests for 200/503 paths + one live-DB guarded case (uses the existing `TEST_DATABASE_URL` guards).
- SCOPE BOUNDARY: existing health route and its test untouched; no DB connection during liveness; no new routes beyond readiness.

## §24 Graceful Shutdown

- CURRENT EVIDENCE: `server.ts:30–38` — `SIGINT`/`SIGTERM` → log → `await app.close()` → `process.exit(0)`. Gaps: (a) a rejected `app.close()` produces an unhandled rejection and a nondeterministic exit; (b) no force-exit timeout, so a stuck keep-alive connection can hang the process forever; (c) no idempotency guard (second signal during drain re-enters); (d) no `uncaughtException`/`unhandledRejection` logging. `app.close()` triggers `onClose → closeDb()` (connection cleanup exists).
- CURRENT RISK: orchestrators escalate to SIGKILL after grace periods anyway, but in-place terminals can hang; failures during shutdown are silent.
- TARGET STATE: shutdown wiring extracted into a small testable module: idempotent guard, try/catch around close (failure → log fatal → exit 1), configurable force-exit timer (constant, default 10s), second-signal fast path; `server.ts` stays a thin entry (contract in §42).
- FILES: new `apps/api/src/lib/shutdown.ts` + `shutdown.test.ts` (P2); modified `apps/api/src/server.ts` (P2).
- TEST GATE: unit tests with stubbed app/logger/process (close success → exit 0 once; close rejection → exit 1; timeout → force exit; second signal → immediate exit).
- SCOPE BOUNDARY: no dependency injection framework; no change to `app.close`/`closeDb` semantics.

## §25 Database Migration Deployment

- CURRENT EVIDENCE: `packages/database/migrate.mjs` loads `.env`, applies pending migrations from the drizzle journal using hash-based idempotent skips, uses `DATABASE_MIGRATION_URL ?? DATABASE_URL`. Defect (verified by source read): on a per-migration failure it logs `FAIL <tag>` and **continues** to the next file, then exits with **code 0** — a deployment would report success with a half-applied schema. No per-migration transaction wrapping; no deploy pipeline exists that calls it.
- CURRENT RISK: silent partial migration on a broken/locked migration; exit 0 means no orchestration system can ever detect the failure; continuing after failure can apply later migrations atop broken state.
- TARGET STATE: runner aborts on first migration failure and exits non-zero (contract in §43); deployment procedure (one-off step before app rollout, forward-fix policy) documented in `docs/deployment.md`.
- FILES: modified `packages/database/migrate.mjs` (P4) + docs (P4).
- TEST GATE: manual verification against the test database (fresh apply green + idempotent re-run green + forced-failure run exits non-zero), plus the full 314-test DB suite unchanged; journal still 21 entries afterward.
- SCOPE BOUNDARY: no `.sql` or journal edits; no transaction-model rewrite beyond abort-on-failure; no `0021`.

## §26 Backup and Restore

- CURRENT EVIDENCE: 0 files reference `pg_dump`/backup/restore; no docs directory; no backup scripts; no scheduled-job config. Data at risk: 45 tables including content, grades, assessments, attendance, audit logs.
- CURRENT RISK: no documented recovery path for data loss or corruption; recovery knowledge exists nowhere in the repository.
- TARGET STATE: `docs/database-backup-restore.md` — provider-neutral logical backup procedure (`pg_dump` custom format), schedule/retention as operator inputs marked PLAN INPUT, step-by-step restore into a disposable database, post-restore verification queries (row counts against `permissions`=29, `role_permissions`=55, migration journal=21 as integrity sentinels). No automation against any live database in V1.
- FILES: new `docs/database-backup-restore.md` (P4).
- TEST GATE: documentation structure review (P5) + cross-link check from deployment doc; procedure execution is an operator drill, recorded in the release checklist (§51).
- SCOPE BOUNDARY: no provider-specific commands presented as fact; no backup cron in-repo; no production database touched by the plan.

## §27 Rollback and Recovery

- CURRENT EVIDENCE: no rollback documentation; migration journal is up-only (drizzle has no down migrations in this repo — 21 files, none reversible); app deployments are undefined (no Dockerfile, no hosting config); git history is a single commit on one branch (no release tags).
- CURRENT RISK: after a bad release, operators have no written sequence for reverting the app versus handling schema state.
- TARGET STATE: `docs/rollback.md` — app rollback = redeploy previous known-good artifact (version recorded by the release checklist); DB = forward-fix only (fix-forward migration is the sole sanctioned schema rollback path; never edit/drop applied migrations); smoke re-run gates the rollback (§50).
- FILES: new `docs/rollback.md` (P4).
- TEST GATE: structure review (P5); cross-linked from deployment doc and checklist.
- SCOPE BOUNDARY: no automatic migration reversal tooling; no claims about a provider's rollback mechanism (§81).

## §28 Deployment Documentation

- CURRENT EVIDENCE: no `docs/` directory at all; README (82 lines, last modified before this session) contains no deployment runbook; no Dockerfile/compose/terraform files; `apps/api` `start` script = `node dist/server.js`; `apps/web` `build` = `tsc -b && vite build` (static output in `dist/`); API listens on `API_HOST`/`API_PORT` (default `0.0.0.0:3001`); database is PostgreSQL (local runtime 18.4).
- CURRENT RISK: nobody but the original author can deploy or even describe the runtime topology; environment contract exists implicitly across source files (§35).
- TARGET STATE: `docs/deployment.md` — topology (static web artifact + Node API + PostgreSQL 18), full environment table per §38, migrate-before-rollout ordering (§43/§47), health vs readiness usage (§42), edge-header and TLS responsibilities (§16/§81), smoke invocation (§50), links to backup/rollback. Provider slots explicitly marked PLAN INPUT.
- FILES: new `docs/deployment.md` (P4).
- TEST GATE: link-existence check in P5; no provider claims (§63 rules).
- SCOPE BOUNDARY: no deployment scripts, no IaC, no provider selection.

## §29 Production Smoke Testing

- CURRENT EVIDENCE: no smoke script, no e2e-deployment checks, no `scripts/` directory. The web has no production-launch assertions beyond unit tests.
- CURRENT RISK: a deployment can be entirely broken (process up, wrong env, DB unreachable, web artifact missing) with every local suite green.
- TARGET STATE: `scripts/smoke.mjs` — zero-dependency, read-only checks with exit code 0/1 (contract in §50): API liveness 200, readiness 200, an identity-protected route without credentials returns 401 (uses `MissingTokenError` → 401 behavior, §21), optional web base URL returns 200 HTML containing `id="root"`. Explicit prohibitions: no writes, no auth attempts, no platform-admin operations (plan §33 precedent).
- FILES: new `scripts/smoke.mjs` (P4).
- TEST GATE: script executed against a locally built and started API (`node dist/server.js`) plus `vite preview` during P4, exit 0; malformed base URL path exits 1 with a named check failure.
- SCOPE BOUNDARY: no playwright/browser dependency; no seeded data assumptions; no network calls beyond the target deployment's own URLs.

## §30 README and Documentation Synchronization

- CURRENT EVIDENCE: `README.md` = 82 lines with links to `docs/ARCHITECTURE.md` and `docs/ENGINEERING.md`, which do not exist (dead links); stack/status sections are stale relative to the shipped domains (Platform Admin, Audit Log, Localization, 45-table schema); no mention of `db:test`/`TEST_DATABASE_URL`/`DB_TEST_CONFIRMATION`; no `docs/` directory exists.
- CURRENT RISK: onboarding and operator guidance actively mislead; dead links destroy trust in the remaining documentation; the safety guards for DB tests are undiscoverable.
- TARGET STATE: README rewritten to match reality — current structure, exact command catalog (including the three verified suites), environment/safety notes, links only to files that exist (the P4/P5 docs). Volatile metrics (test totals) are not embedded; instead the README states how to run the gates.
- FILES: modified `README.md` (P5), `.env.example` comment updates (P5), new `docs/release-checklist.md` (P5).
- TEST GATE: link-existence script over README/docs (every relative link resolves), forbidden-phrase scan clean, full suites unchanged.
- SCOPE BOUNDARY: documentation only — no code, no dependency or version changes.

## §31 Dependency / Security Audit Policy

- CURRENT EVIDENCE: live `pnpm audit` run this session over 482 dependencies: **0 critical, 10 high, 5 moderate, 0 low**. Affected installed versions: `fastify` 5.12.0 (advisory `<5.12.1` ×2 moderate: schema-validation bypass; X-Forwarded-* spoofing under trustProxy), `drizzle-orm` 0.38.4 (advisory `<0.45.2` **high** — SQL injection via improperly escaped SQL identifiers), `fast-uri` 3.1.5 + 4.1.2 (8 high advisories, transitive), `js-yaml` 4.3.1 (high, dev-tooling transitive), `esbuild`/`vitest`/`@vitest/mocker` (moderate, dev tooling). No audit runs in any workflow (none exists), no Dependabot/renovate config.
- CURRENT RISK: known-high advisories on production-path packages (`drizzle-orm`, `fastify`, `fast-uri`) are undiscovered by process; blind zero-vulnerability gating would fail immediately and be reverted by habit.
- TARGET STATE: CI runs `pnpm audit` as a **reporting step** (non-blocking) with a written triage policy: 0 critical is a release gate recorded in the checklist; high/moderate findings get per-CVE disposition (upgrade-now / accepted-with-rationale / not-on-runtime-path) before any real production deployment; dependency **upgrades themselves are a separate scope item** after V1, because upgrading `drizzle-orm`/`fastify` would risk the frozen 3269-test baseline and belongs in its own review.
- FILES: `.github/workflows/ci.yml` audit step (P3), policy text in `docs/release-checklist.md` (P5).
- TEST GATE: audit step executes and uploads/prints results on every CI run.
- SCOPE BOUNDARY: no dependency version changes in V1 (§61), no lockfile edits, no vulnerability "fix" by suppression files.

## §32 Toolchain Pinning and Reproducibility

- CURRENT EVIDENCE: `packageManager: pnpm@9.15.4` (corepack-compatible), `engines: node>=20, pnpm>=9`; no `.nvmrc`/`.node-version`/`.npmrc`/`.tool-versions`; `pnpm-lock.yaml` present; no CI consumes `--frozen-lockfile`; local verified runtime is Node 24.16.0. Root `clean` scripts use `rm -rf` (POSIX shell).
- CURRENT RISK: "node>=20" spans many majors; contributors/CI can silently use different Node/pnpm than the one that produced the verified baseline; lockfile drift can go unnoticed without frozen installs.
- TARGET STATE: `.nvmrc` = `24.16.0` (the exact runtime of the green baseline), CI pinned via `node-version-file`, corepack enabled so `packageManager` enforces pnpm 9.15.4, all installs use `--frozen-lockfile`; `engines` left unchanged (tightening is unnecessary once CI pins).
- FILES: new `.nvmrc` (P3), `.github/workflows/ci.yml` (P3).
- TEST GATE: CI run demonstrates pinned versions in job logs.
- SCOPE BOUNDARY: no engine-range changes, no lockfile regeneration, no `.npmrc` policy beyond what CI needs.

## §33 Release Checklist and Release Process

- CURRENT EVIDENCE: no checklist, no release docs, no tags (single commit), no version automation; all four packages at `0.1.0`; health endpoint reports `version:"0.1.0"` (asserted by `health.test.ts`).
- CURRENT RISK: releases (if any) are ad hoc; nothing forces the full gate set, the permission sentinels, the smoke run, or the audit triage before shipping.
- TARGET STATE: `docs/release-checklist.md` — ordered gates: frozen suites green, static gates green, migration journal check (21 entries, no unexpected `0021`), permission sentinels (29/55), dependency-audit disposition recorded, env contract reviewed for the target deployment (§38), smoke exit 0, backup drill freshness, docs link check, closure report present. Version/build-number policy per §62.
- FILES: new `docs/release-checklist.md` (P5).
- TEST GATE: structure review + link check in P5; exercised for the first time in P6.
- SCOPE BOUNDARY: no version bump, no tagging, no build-number assignment in V1.

## §34 Debug / Test Surface and Source-Map Policy

- CURRENT EVIDENCE: no test/debug/admin routes registered outside the module route files (app.ts route list reviewed — health, me, tenancy, academics, content, grades, assessments, assignments, attendance, invitations, memberships, notifications, reports, rooms, subjects, session types, scheduled sessions, offering enrollments, announcements, audit-logs, account, platform-admin); `apps/web` contains 0 `console.*` calls in non-test sources and 0 `dangerouslySetInnerHTML`; 0 matches for stack-trace exposure in responses (§21). Source maps: API `tsconfig.base.json` has `sourceMap: true` + `declarationMap: true` → `dist/` emits `.js.map` files; API serves no static files (no `@fastify/static`), so maps are never exposed over HTTP by the app; web `vite.config.ts` sets no build sourcemap (Vite default off → production SPA ships without maps).
- CURRENT RISK: low. The only nuance is an operator deploying `dist/` behind a web server that serves all files — would expose API maps (source disclosure, not secrets).
- TARGET STATE: policy documented in deployment doc: API maps stay build-side only (never served); web build keeps sourcemaps off for production; debug/test surface remains route-list-reviewed at each phase gate (re-run of the route scan).
- FILES: `docs/deployment.md` (P4).
- TEST GATE: route-surface re-scan at P6 (zero new unauthenticated routes beyond `GET /health`, `GET /health/ready`).
- SCOPE BOUNDARY: no tsconfig changes, no CSP/vite build changes.

---

# PART B — ENVIRONMENT AND SURFACE INVENTORIES

## §35 Environment Variable Inventory (code-read keys, from full source scan)

| Key | Read by | Mode | Current default / failure | Post-V1 rule (§38) |
|---|---|---|---|---|
| `API_PORT` | api server.ts:16 | all | `3001` | optional, integer 1–65535, default 3001 |
| `API_HOST` | api server.ts:17 | all | `0.0.0.0` | optional, default 0.0.0.0 |
| `API_CORS_ORIGIN` | api app.ts:131 | all | `http://localhost:5173` (fail-open) | **required in production**; dev default kept; test neutral |
| `SUPABASE_URL` | require-identity, require-supabase-identity, content-storage | runtime | unset tolerated until first use (storage throws `ContentStorageUnavailableError`) | **required in production** (startup); dev/test unchanged |
| `SUPABASE_SERVICE_ROLE_KEY` | content-storage.adapter:4 | runtime | unset tolerated until first use | **required in production** (startup); dev/test unchanged |
| `SUPABASE_STORAGE_BUCKET` | content-storage.adapter:5 | runtime | `"content"` | optional (default kept) |
| `DATABASE_URL` | database.ts:30 via `parseDatabaseConfig`, migrate.mjs, drizzle.config.ts, seeds | runtime | throws on first DB use | required in production **at startup**; lazy path kept in dev/test |
| `DATABASE_MIGRATION_URL` | drizzle.config.ts, migrate.mjs | tooling | falls back to `DATABASE_URL` | unchanged (tooling-only) |
| `TEST_DATABASE_URL` | db tests helpers.ts, api global-setup + live-db tests | test | throws if missing (guarded) | unchanged — safety guard stays |
| `DB_TEST_CONFIRMATION` | db tests helpers.ts | test | must equal `development` | unchanged — safety guard stays |
| `VITE_API_BASE_URL` | web api-client.ts:4 | build/runtime | `http://localhost:3001/api/v1` fallback | dev fallback kept; **production throws when absent** (§14) |
| `VITE_SUPABASE_URL` | web supabase.ts | build/runtime | throws when absent | unchanged |
| `VITE_SUPABASE_ANON_KEY` | web supabase.ts | build/runtime | throws when absent | unchanged |
| `LOG_LEVEL` (new) | — | all | does not exist | optional, default `info`, validated |
| `NODE_ENV` (new) | — (introduced by P1) | all | not read today | mode selector for the rules above |

Notes: seed-only keys (`PLATFORM_ADMIN_APPLICATION_USER_ID`) and root `.env` content (3 lines: `DATABASE_URL`, `TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION`) are documented in P5 `.env.example`/README; the API server entry loads no `.env` (process environment only) — documented, unchanged.

## §36 Unauthenticated Endpoint Inventory (rate-limit evidence)

- `GET /api/v1/health` — only route without an identity preHandler; read-only liveness.
- Post-V1 adds `GET /api/v1/health/ready` (§23) — also unauthenticated, read-only.
- Everything else: `requireIdentity` (tenant/authorization/permission chain) or `requireSupabaseIdentity` (account activation). Login/OTP/refresh live in Supabase-hosted auth, outside this API.
- Conclusion feeding §18/§56: no in-repo unauthenticated credential or mutation surface exists today.

---

# PART C — TARGET STATE CONTRACTS

## §37 Target Architecture (post-V1, descriptive)

- API: `server.ts` (thin entry: env mode validation → buildApp → listen → shutdown module) → `app.ts` (logger options incl. redaction + level, CORS from validated config, security-headers plugin, error handler, routes) → `modules/*` (unchanged domain logic).
- Web: unchanged feature architecture; only base-URL resolution gains the production guard mirroring `supabase.ts`.
- Tooling: root scripts express the canonical serialized gate; `.github/workflows/ci.yml` automates static + API → DB → WEB against ephemeral PostgreSQL 18; `scripts/smoke.mjs` verifies a live deployment read-only.
- Docs: `README.md` (map + commands) → `docs/deployment.md`, `docs/database-backup-restore.md`, `docs/rollback.md`, `docs/release-checklist.md`.

## §38 Environment Contract (target)

- Modes: `production` = strict fail-fast; `development` = current defaults preserved; `test` = neutral (no new required keys; vitest env unchanged).
- Production startup fails when: `API_CORS_ORIGIN` missing/empty/not http(s) URL; `SUPABASE_URL` missing; `SUPABASE_SERVICE_ROLE_KEY` missing; `DATABASE_URL` missing (moved from lazy to startup).
- Error messages name the key only — never values, never connection strings.
- Validation implemented with Zod (existing dependency), one module, called once at startup (API) and once at module load (web, existing pattern).
- Web production build fails at runtime boot (not at `vite build`) when `VITE_API_BASE_URL` is absent — CI artifact builds stay secret-free.
- Development/test behavior diffs must be zero: proven by running the full API + Web suites with no new env keys.

## §39 CORS Target Contract (testable)

- Production: origin strictly equals configured `API_CORS_ORIGIN`; unset → startup aborts (error names the key).
- Development: allow `http://localhost:5173` (current default).
- Test: `app.inject` with `Origin: http://localhost:5173` → response carries `access-control-allow-origin`; a disallowed origin in production-mode test → no allow-origin header.
- `credentials: true` retained unchanged; preflight behavior unchanged.
- No wildcard origin permitted in any mode.

## §40 Security-Header Target Contract

Set via a single Fastify `onSend`-style hook on every response (API JSON):

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `X-Frame-Options: DENY`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-site`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

Explicitly not set by the app: `Strict-Transport-Security` (edge/TLS owner, §81), CSP (§55). Existing headers must not be duplicated or overridden (hook preserves any route-set values).

## §41 Logging + Redaction Target Contract

- Logger options exported from `apps/api/src/lib/logger-options.ts`: level from `LOG_LEVEL` (default `info`), `requestIdHeader: "x-request-id"`, `redact` paths: `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`.
- Test: build a pino instance with these options into a memory stream; log a request object containing `authorization: Bearer <sentinel>`; assert output contains no sentinel substring.
- Production log volume/format otherwise unchanged (same 4 application log lines plus Fastify's per-request lines).

## §42 Health + Readiness + Shutdown Target Contract

- `GET /api/v1/health` — unchanged: 200 `{status:"ok", timestamp, version:"0.1.0"}`; no DB dependency.
- `GET /api/v1/health/ready` — `SELECT 1` with ≤2s timeout: success → 200 `{status:"ready", timestamp}`; failure/timeout → 503 `{status:"unavailable", timestamp}`; never throws a 500.
- Shutdown module: first signal → log → `app.close()` (which closes DB) → exit 0; close rejection → fatal log → exit 1; force-exit timer at 10s; second signal during drain → immediate exit 1; handlers registered for SIGINT + SIGTERM.

## §43 Migration-Runner Target Contract

- Happy path: apply all pending from journal; each success logged with tag; exit 0 only if every pending migration succeeded.
- Failure path: log failing tag + sanitized error → **stop immediately** (no further files) → exit code 1.
- Idempotent re-run with zero pending → exit 0 (current behavior preserved).
- Environment: `DATABASE_MIGRATION_URL ?? DATABASE_URL`; runner never auto-invoked by CI against shared databases (§11 boundary).

## §44 CI Target Contract (GitHub Actions)

Workflow `.github/workflows/ci.yml`, triggers `push` + `pull_request`, concurrency cancel-in-progress:

Job `static` (no database):
1. checkout; `node-version-file: .nvmrc`; corepack enable; `pnpm install --frozen-lockfile`
2. `pnpm run typecheck`, `pnpm run lint`, `pnpm run build` (root scripts; build orders shared first), `pnpm db:check`
3. `pnpm audit` (reporting step, `continue-on-error: true`, output visible — policy §31)

Job `tests` (PostgreSQL 18 service — matches local runtime 18.4):
1. same setup; job env: `DATABASE_URL`, `TEST_DATABASE_URL`, `DATABASE_MIGRATION_URL` = service URL (`postgresql://postgres:postgres@localhost:5432/app_test`), `DB_TEST_CONFIRMATION=development`
2. write root `.env` containing those same values (dotenv does not override process env; live-db tests throw when `../../.env` is absent — evidence: `authorization-context.live-db.integration.test.ts` error branch)
3. `pnpm --filter @education-template/database run db:migrate` (fresh service DB → schema + RBAC inserts from migrations 0007/0013/0019/0020)
4. `pnpm --filter @education-template/api run test`
5. `pnpm --filter @education-template/database run db:test`
6. `pnpm --filter @education-template/web run test`

Order API → DB → WEB reproduces the proven local baseline runner exactly; each job step is fail-fast.

## §45 Test-Database CI Strategy

- Ephemeral single-use `postgres:18` service container per run; no external database; no shared state between runs.
- Serialization inside `tests` job (API before DB) because both suites use the same `TEST_DATABASE_URL` — the same sequencing that produced the green baseline (§4).
- Guards travel with the design: `TEST_DATABASE_URL` + `DB_TEST_CONFIRMATION=development` remain mandatory; CI never sets either against anything but the ephemeral service; `db:migrate` runs only against the service URL.
- Contingency recorded: if API↔DB interference appears in CI, split into two jobs with separate service databases (both remain ephemeral) — decision recorded, not pre-implemented.

## §46 Documentation Architecture (target)

```
README.md                         — map, quickstart, command catalog, safety notes, links (P5)
docs/deployment.md                — topology, env table, migrate ordering, health/ready, edge headers, CSP target set, source-map policy, observability decision record (P4)
docs/database-backup-restore.md   — pg_dump backup, restore drill, verification sentinels (P4)
docs/rollback.md                  — app redeploy, DB forward-fix, smoke re-gate (P4)
docs/release-checklist.md         — ordered release gates + audit disposition policy (P5)
RELEASE-HARDENING-PLAN.md         — this plan (done)
```

No `docs/ARCHITECTURE.md`/`docs/ENGINEERING.md` resurrection — README absorbs structure/rules, dead links removed (§30).

## §47 Deployment Workflow Target (provider-neutral)

1. Build artifacts (API `dist/`, web `dist/`) on pinned toolchain with `VITE_API_BASE_URL` set for the target environment.
2. Provision/verify database; run `db:migrate` as a **single one-off step** (exit code checked, §43) **before** rolling the new API.
3. Set production env keys per §38; start API; verify `GET /health` 200 then `GET /health/ready` 200.
4. Serve web artifact; run `scripts/smoke.mjs` (exit 0 required).
5. Record artifact version in the release checklist entry.

## §48 Backup/Restore Workflow Target

- Backup: `pg_dump -Fc` to operator-controlled storage on operator-defined schedule/retention (PLAN INPUT slots in the doc).
- Restore drill: restore dump into a disposable database → run verification sentinels (permissions=29, role_permissions=55, journal=21, table count=45) → record drill date in release checklist.
- Nothing in the plan executes against a production database.

## §49 Rollback Workflow Target

1. Stop rollout of the bad artifact; redeploy previous known-good artifact (version from checklist record).
2. Set env back per that version's contract; start; health + readiness + smoke.
3. Schema issues → forward-fix migration only (no editing applied files; no down path exists).
4. If data corruption suspected → restore drill per §48 into a fresh database, then re-point.

## §50 Smoke-Test Workflow Target

`node scripts/smoke.mjs` with `SMOKE_API_BASE_URL` (required) and `SMOKE_WEB_URL` (optional):

1. `GET {api}/health` → 200, `status:"ok"`, version string present.
2. `GET {api}/health/ready` → 200, `status:"ready"`.
3. `GET {api}/platform/administrators` without Authorization → 401 (uses the `MissingTokenError` chain).
4. If `SMOKE_WEB_URL` set → `GET {url}/` → 200, HTML contains `id="root"`.
5. Any failure → named check printed, exit 1; all pass → exit 0.

Prohibited: any POST/PUT/PATCH/DELETE, any credential use, any platform-admin grant/revoke, any local database access.

## §51 Release-Checklist Target Contents

Ordered gates (each with the exact command or artifact): frozen suites green (§4); static gates green; `db:check` + `db:generate` clean; journal = 21 entries with no unexpected `0021`; permission sentinels 29/55; dependency-audit disposition recorded (0 critical gate + per-CVE notes, §31); env contract review for target deployment (§38); smoke exit 0 (§50); backup drill fresh (§48); docs link check; git worktree clean of secrets; closure report present (P6).

---

# PART D — DECISIONS

## §52 CI Provider Decision

`CI PROVIDER: GitHub Actions`. Justification: sole git remote is GitHub; no CI provider exists in-repo; choosing the platform the repository already lives on requires no new account/infrastructure assumption. (Deployment/hosting provider remains unresolved — §81.)

## §53 Toolchain Pinning Decision

`.nvmrc = 24.16.0` — the exact Node runtime that produced the verified 3269/3269 baseline; pnpm 9.15.4 via corepack `packageManager`; `--frozen-lockfile` everywhere. `engines` unchanged.

## §54 Security-Header Implementation Decision

Manual Fastify hook (`+0` dependencies) chosen over `@fastify/helmet`: our need is a fixed six-header set on JSON responses (§40); helmet would add a production dependency, its CSP defaults are explicitly unsafe for our SPA until §55 lands, and the repo has no package-install latitude in this plan (§61). Rejected alternatives recorded: proxy-injected headers (hosting unknown, §81), per-route headers (inconsistent).

## §55 Content-Security-Policy Decision

`CSP: DEFERRED — PLAN DECISION`. Rationale: no hosting edge exists to set headers; the inline bootstrap script and Supabase connections require a compatibility pass (§17). Target directive set + pre-enforcement checklist are documented in `docs/deployment.md` during P4 so enforcement is a config decision later, not a design task.

## §56 Rate-Limiting Decision

`RATE LIMITING: DEFERRED — PLAN DECISION (not installed in V1)`. Evidence basis: exactly one unauthenticated endpoint exists repo-wide (read-only liveness, §36); credential endpoints live in Supabase-hosted auth; a global limiter would touch every one of the frozen 3269 tests. Revisit conditions (any one triggers a new plan): an in-repo unauthenticated mutation/credential endpoint appears; Supabase-side limits are configured and an API-side layer is requested; a hosting edge rate-limit policy is selected and application-level defense is still wanted.

## §57 Observability Decision

`OBSERVABILITY: PROVIDER-NEUTRAL BASELINE ONLY`. V1 ships structured logs + request IDs + readiness (§42). No vendor SDK is chosen, referenced, or installed; `docs/deployment.md` records the three integration points for a future operator choice (error handler, shutdown fatal path, log pipeline destination).

## §58 Dependency Audit Disposition (live numbers)

- `pnpm audit` (this session): 482 dependencies — **0 critical / 10 high / 5 moderate / 0 low**.
- Production-path items requiring disposition before any real deployment: `drizzle-orm 0.38.4` (high), `fastify 5.12.0` (moderate ×2), `fast-uri 3.1.5/4.1.2` (high, transitive).
- Dev-tooling items: `js-yaml`, `esbuild`, `vitest`, `@vitest/mocker`.
- Policy: CI reporting step (§44); `0 critical` is a hard release-checklist gate; each high/moderate gets an explicit disposition note; **upgrades are post-V1 scope** (risking the frozen baseline requires its own review).

## §59 Migration Decision

`MIGRATION 0021 REQUIRED: NO` — `db:check` and `db:generate` are green (§4); the hardening scope contains zero schema-affecting changes; the journal stays at 21 entries through P6.

## §60 Permission / Role-Mapping Decisions

- `PERMISSION DELTA: +0` (remains 29).
- `ROLE-MAPPING DELTA: +0` (remains 55; student 11 / teacher 18 / admin 26).
- No new roles, no permission renames, no seed changes; `rbac.db.test.ts` sentinels enforce this in every phase gate.

## §61 Dependency Delta Decision

`PROJECTED DEPENDENCY DELTA: +0 production / +0 development` — P1 uses existing `zod` + Fastify/pino primitives; P2 is a native hook + native redaction config; P3 uses corepack/lockfile already present; P4/P5 are zero-dependency scripts and documents. No `pnpm add`/`pnpm install <pkg>` occurs in any phase. Actual delta re-measured at P6 against this projection.

## §62 Build / Version Policy

- All packages remain `0.1.0`; health `version:"0.1.0"` stays truthful (its test is a gate).
- `OFFICIAL BUILD NUMBER: NOT ASSIGNED` — no build-number file, no tag, no version bump in V1.
- Future versioning/tagging is an operator decision recorded in `docs/release-checklist.md`, executed outside this plan.

## §63 Production-Readiness Terminology Rules

- This plan never states the system is production-ready; V1 output is "hardening gates and operations documentation in place".
- Such a statement becomes permissible only in a closure report after every checklist gate (§51) passes — decided by reviewers, not by this plan.
- Provider-dependent capabilities (hosting, TLS, backup cadence, monitoring) are always labeled PLAN INPUT/OPERATOR DECISION (§81), never asserted as configured.

---

# PART E — EXECUTION PLAN

## §64 Phase Overview (P0–P6) with Hard Stops

| Phase | Name | Hard stop (must not happen in this phase) |
|---|---|---|
| P0 | Plan review (this document) | any implementation before review sign-off |
| P1 | Production configuration foundation | new dependencies; test/dev behavior changes; permission/CORS semantics beyond fail-closed production |
| P2 | Runtime security + operational safety | rate limiting; monitoring SDK; changes to existing health route/test; log format changes beyond redaction/level |
| P3 | CI + reproducible validation | edits to test sources; dependency/lockfile changes; CI running anything beyond defined gates |
| P4 | Deployment + database operations | migration/journal edits; destructive commands; provider claims; smoke performing writes |
| P5 | Documentation + release process | source-code changes; version/build-number changes; embedding volatile test totals |
| P6 | Final integrated closure | any code change; the closure report is the only permitted new file |

## §65 Phase P1 — Production Configuration Foundation

- Scope: API env module (mode-based validation, §38), CORS fail-closed production (§39), `LOG_LEVEL` (§19), web base-URL production guard (§14).
- Files: new `apps/api/src/config/env.ts`, `apps/api/src/config/env.test.ts`; modified `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/api-client.test.ts`.
- Tests (logical cases): production missing/invalid `API_CORS_ORIGIN` → startup error naming the key (no value in message); production valid → app boots; development → localhost default; test mode → no new required keys; `SUPABASE_URL`/`SERVICE_ROLE`/`DATABASE_URL` production-required paths; `LOG_LEVEL` validation incl. bad value rejection; CORS header echo via inject; web base URL: present value used / dev fallback kept / production throws naming `VITE_API_BASE_URL`.
- Gate: API + Web typecheck, lint, build, test green (full frozen suites; counts ≥ §4 baseline).
- Hard stop: see §64.

## §66 Phase P2 — Runtime Security + Operational Safety

- Scope: security-headers hook (§40), logger options extraction + redaction (§41), shutdown module (§42), readiness route (§42), error-disclosure regression lock (§21).
- Files: new `apps/api/src/plugins/security-headers.ts` (+test), `apps/api/src/lib/logger-options.ts` (+test), `apps/api/src/lib/shutdown.ts` (+test), `apps/api/src/modules/health/health.readiness.test.ts`, `apps/api/src/app.error-responses.test.ts`; modified `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/modules/health/health.routes.ts`.
- Tests (logical cases): six headers present with exact values on 200/400/404/500; route-set headers not clobbered; redaction proof via memory-stream logger (sentinel token absent); shutdown: success/exit0, rejection/exit1, timeout force-exit, second-signal fast path, idempotency; readiness: ready 200, unavailable 503, never 500, plus guarded live 200; error lock: unknown → generic 500 (no stack/message), Zod → 400 details, AppError passthrough, missing token → 401.
- Gate: full three-suite run green; existing `health.test.ts` untouched and green; route re-scan shows only the added readiness route.
- Hard stop: see §64.

## §67 Phase P3 — CI + Reproducible Validation

- Scope: workflow (§44), test-DB strategy (§45), root test serialization (§12), toolchain pins (§32), audit reporting step (§31).
- Files: new `.github/workflows/ci.yml`, `.nvmrc`; modified root `package.json`.
- Tests (logical cases): root `pnpm test` runs API → DB → WEB in order and exits 0; CI pipeline green on a fresh branch (static job + tests job incl. migrate bootstrap); audit step visible in logs; job logs show Node 24.16.0 / pnpm 9.15.4 / frozen install.
- Gate: CI green twice in a row on the branch (flake check); local root `pnpm test` green.
- Hard stop: see §64.

## §68 Phase P4 — Deployment + Database Operations

- Scope: migration-runner fix (§25/§43), `docs/deployment.md` (§28), backup/restore doc (§26), rollback doc (§27), smoke script (§29/§50), source-map + edge/CSP + observability notes (§17/§22/§34).
- Files: modified `packages/database/migrate.mjs`; new `docs/deployment.md`, `docs/database-backup-restore.md`, `docs/rollback.md`, `scripts/smoke.mjs`.
- Tests (logical cases): migrate fresh-apply exit 0; re-run idempotent exit 0; forced failure (injected bad migration in a scratch journal copy) exit 1 with no further files applied; DB suite 314/314 green afterward; journal still 21; smoke: live API+preview → exit 0; bad base URL → exit 1 naming the failed check.
- Gate: full three suites + `db:check`/`db:generate` clean + smoke demonstration recorded.
- Hard stop: see §64.

## §69 Phase P5 — Documentation + Release Process

- Scope: README rewrite (§30), `.env.example` comment reconciliation (dead/extra keys noted, new keys documented), `docs/release-checklist.md` (§33/§51), link hygiene.
- Files: modified `README.md`, `.env.example`; new `docs/release-checklist.md`.
- Tests (logical cases): relative-link checker over README + docs → all resolve; forbidden-phrase scan clean; command catalog in README matches `package.json` scripts; env table matches §35 inventory; full suites re-run green (docs-only phase).
- Gate: link check + phrase scan + suites green.
- Hard stop: see §64.

## §70 Phase P6 — Final Integrated Closure

- Scope: re-run every gate end-to-end (full three suites, static gates, `db:check`/`db:generate`, CI green, smoke exit 0), re-verify immutable pins (migration 21/`0021` absent, permissions 29/55, dependency delta vs §61 projection), audit git inventory against §72–§74, then write `RELEASE_HARDENING_V1_IMPLEMENTATION_CLOSURE_REPORT.md`.
- Files: new closure report only.
- Gate: closure report verification block passes; its final review line is supplied by the closure task's own instructions (not guessed here).
- Hard stop: see §64.

## §71 Implementation Order and Rationale

`P0 → P1 → P2 → P3 → P4 → P5 → P6`, one phase per review gate:

- P1 first: every later phase consumes the validated config/logger/logger-level surface.
- P2 second: safety features land before the pipeline that will gate them.
- P3 third deliberately: from here on, every subsequent change is CI-gated (docs and runner edits included).
- P4 then P5: docs reference the readiness route and CI that now exist.
- P6 last: closure re-verifies everything from a single stable HEAD.
- Phases are strictly sequential in V1; parallelizing P4/P5 is permitted only after P3 is green, and P6 requires P1–P5 complete.

## §72 New-File Inventory (18 files + P6 report)

| Phase | Files |
|---|---|
| P1 (2) | `apps/api/src/config/env.ts`, `apps/api/src/config/env.test.ts` |
| P2 (8) | `apps/api/src/plugins/security-headers.ts`, `apps/api/src/plugins/security-headers.test.ts`, `apps/api/src/lib/logger-options.ts`, `apps/api/src/lib/logger-options.test.ts`, `apps/api/src/lib/shutdown.ts`, `apps/api/src/lib/shutdown.test.ts`, `apps/api/src/modules/health/health.readiness.test.ts`, `apps/api/src/app.error-responses.test.ts` |
| P3 (2) | `.github/workflows/ci.yml`, `.nvmrc` |
| P4 (4) | `docs/deployment.md`, `docs/database-backup-restore.md`, `docs/rollback.md`, `scripts/smoke.mjs` |
| P5 (1) | `docs/release-checklist.md` |
| P6 (1) | `RELEASE_HARDENING_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (excluded from the 18) |

## §73 Modified-File Inventory (9 distinct files)

| Phase | Files |
|---|---|
| P1 | `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/api-client.test.ts` |
| P2 | `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/modules/health/health.routes.ts` (first two overlap P1) |
| P3 | root `package.json` |
| P4 | `packages/database/migrate.mjs` |
| P5 | `README.md`, `.env.example` |

## §74 Deleted-File Inventory

`DELETED FILES: 0` — no phase removes a file; dead README links are rewritten, not deleted targets.

## §75 New-Test Inventory (logical cases; frozen totals unchanged for existing suites)

- Env module: 6 cases (§65).
- CORS behavior: 2 cases (allowed echo, disallowed no-header).
- Security headers: 5 cases (four status classes + no-clobber).
- Redaction: 2 cases (token absent, cookie absent).
- Shutdown: 5 cases (§66).
- Readiness: 3 cases (ready, unavailable, live-DB guarded).
- Error-disclosure lock: 4 cases.
- Web base-URL resolution: 3 cases.
- Root serialized gate + CI: process-level verifications (§67).
- Migrate runner + smoke: 7 process-level cases (§68).
- Existing totals must only grow: API ≥1541, DB ≥314, Web ≥1414, total ≥3269 (no existing test deleted or weakened).

## §76 Regression Strategy

- After **every** phase change: `pnpm run typecheck`, `pnpm run lint`, `pnpm run build`, then the three suites in API → DB → WEB order; after P1–P6 also `db:check` + `db:generate` (must stay clean).
- Counts compared against §4: pass counts may rise, never fall; file/suite counts may rise, never fall.
- Flake policy: if the known `content.concurrency.integration.test.ts` C4 fails, re-run that file once for signal, record it as the known flake, never "fix" it inside V1; any other failure blocks the phase.
- CI must be green before opening the next phase (P3 onward).
- Git inventory audited against §72–§74 at P6 (extra files = phase violation).

## §77 Risk Matrix

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | P1 strict production validation breaks an external deployment missing `API_CORS_ORIGIN` | medium | high | strict only when mode=production; dev/test paths proven unchanged by full suites; checklist env review (§51) before deploy |
| R2 | Web production base-URL throw white-screens a misconfigured SPA | medium | medium | error names the key at boot; deployment doc lists it as build-time input; local dev fallback preserved |
| R3 | API↔DB suite interference in CI (historical hook timeouts) | low | high | proven serialization order (§45); recorded contingency: separate ephemeral DBs |
| R4 | CI `.env` materialization subtlety breaks live-db tests | medium | medium | explicit step in §44 grounded in the missing-file throw evidence; first CI run is P3's acceptance gate |
| R5 | `migrate.mjs` abort-on-failure changes ops expectations | low | medium | documented in `docs/deployment.md`; exit codes specified in §43 |
| R6 | Security headers break an unknown edge/proxy | low | low | additive headers only, no-clobber rule, exact-value tests |
| R7 | Known C4 flake masks real failures | medium | low | §76 re-run-once policy, phase-blocking otherwise |
| R8 | Audit advisories escalate between plan and release | medium | medium | reporting step each run; 0-critical gate; dispositions re-checked at P6 |
| R9 | Scope creep reopens frozen domains (§7) | low | high | hard stops (§64), inventory audits (§72–§74), permission sentinels every gate |
| R10 | Force-exit timer misbehaves in unit tests | low | low | stubbed process/timer unit tests; constant, no env key |

## §78 Release-Blocker Classification

- BLOCKER (must be closed by V1 before any real deployment): fail-open production CORS (§15), missing production env validation (§13), migration runner exit-0 defect (§25), absent CI (§11), absent smoke (§29), absent backup/rollback/deployment docs (§26–§28), absent release checklist (§33).
- REQUIRED IN V1 (closes verified gaps, shipped in phases): security headers (§16), redaction (§20), readiness (§23), shutdown hardening (§24), README/docs sync (§30), root-gate serialization (§12), toolchain pins (§32), audit reporting (§31).
- DEFERRED — PLAN DECISION: rate limiting (§56), CSP enforcement (§55).
- PROVIDER DECISION (operator): edge headers/HSTS, hosting/TLS, monitoring vendor (§57), backup schedule/retention (§48), deployment provider (§81).
- SEPARATE SCOPE (post-V1): dependency upgrades (§58), load testing, metrics dashboards.

## §79 Required vs Deferred Classification (full 24-domain inventory)

| # | Domain | Classification | Phase |
|---|---|---|---|
| 1 | CI gates | REQUIRED | P3 |
| 2 | Root canonical gate | REQUIRED | P3 |
| 3 | API env validation | REQUIRED | P1 |
| 4 | Web env contract | REQUIRED | P1 |
| 5 | CORS fail-closed | REQUIRED | P1 |
| 6 | API security headers | REQUIRED | P2 |
| 7 | Edge/web headers | PROVIDER DECISION (documented) | P4 |
| 8 | CSP | DEFERRED — PLAN DECISION | P4 doc |
| 9 | Rate limiting | DEFERRED — PLAN DECISION | — |
| 10 | LOG_LEVEL control | REQUIRED | P1 |
| 11 | Log redaction | REQUIRED | P2 |
| 12 | Error-disclosure lock | REQUIRED (tests only) | P2 |
| 13 | Observability/monitoring | PROVIDER DECISION (baseline only) | P4 doc |
| 14 | Readiness probe | REQUIRED | P2 |
| 15 | Graceful shutdown | REQUIRED | P2 |
| 16 | Migration runner exit codes | REQUIRED | P4 |
| 17 | Backup/restore | REQUIRED (docs) | P4 |
| 18 | Rollback | REQUIRED (docs) | P4 |
| 19 | Deployment docs | REQUIRED | P4 |
| 20 | Smoke testing | REQUIRED | P4 |
| 21 | README/docs sync | REQUIRED | P5 |
| 22 | Dependency audit policy | REQUIRED (reporting) | P3+P5 |
| 23 | Toolchain pinning | REQUIRED | P3 |
| 24 | Release checklist | REQUIRED | P5 |
| — | Debug surface + source maps | ALREADY SUFFICIENT (policy note) | P4 doc |

## §80 Security and Privacy Constraints (binding on every phase)

- Never log or echo secrets: env values, tokens, cookies, connection strings, service-role keys (enforced by §41 redaction + message rules in §38).
- Test data stays synthetic (`@test.example.com` patterns per existing helpers); no production data in tests, docs, or smoke output.
- `.env` stays git-ignored (current `.gitignore` rule verified); `.env.example` carries non-secret sample values only.
- Test-DB guards (`TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION=development`) are never weakened or bypassed.
- Smoke and CI are read-only against databases beyond the ephemeral CI service; no platform-admin grant/revoke invoked anywhere in automation.
- No new network egress introduced by any phase (no SDKs, no telemetry).

## §81 Provider-Neutral Unresolved Decisions (PLAN INPUT slots)

1. Hosting/static-serving provider for the web artifact and its header/TLS configuration.
2. Deployment runtime for the API (VM/container/PaaS) and process manager.
3. TLS termination point and HSTS policy owner.
4. Backup storage location, schedule, retention window.
5. Monitoring/error-tracking vendor (post-decision: §57 integration points).
6. Rate-limiting layer if revisit conditions (§56) trigger.
7. Release tagging/build-number convention (§62).
8. Release-branch policy (repo currently has one commit on one branch).

## §82 Blockers

- Plan-level blockers: none — all evidence needed for this plan was gathered from the repository (no missing prerequisites).
- Implementation-phase blockers: none anticipated; each phase's gate defines its own stop condition.

---

## §83 Verdict Counts

- Verified baseline: API 1541/1541, DATABASE 314/314, WEB 1414/1414 → **TOTAL 3269/3269 pass**, 239 test files, 983 suites (fresh re-run this session).
- Migrations: 21 journal entries, latest `0020_neat_agent_brand`, `0021` ABSENT; `db:check` + `db:generate` clean; 45 tables.
- Permissions: 29; role mappings: 55 (student 11 / teacher 18 / admin 26); roles: 3.
- Dependencies: 482 → audit 0 critical / 10 high / 5 moderate / 0 low; projected delta +0 production / +0 development.
- Plan inventory: 18 new files (+1 P6 report), 9 modified files, 0 deleted files; 24 classified domains (18 REQUIRED, 2 DEFERRED, 4 PROVIDER DECISION / ALREADY SUFFICIENT); 6 implementation phases (P1–P6) + P0 plan.
- Git at plan time: 317 status entries, 520 tracked files; this round adds exactly 1 untracked file.

## §84 Final Verdict Block

RELEASE HARDENING V1 PLAN: PENDING REVIEW — IMPLEMENTATION-READY
AUTHORITY: POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md — NEXT SELECTED TARGET: RELEASE HARDENING V1 / NEXT WORKFLOW: PLAN ONLY
MIGRATION 0021 REQUIRED: NO
PERMISSION DELTA: +0
ROLE-MAPPING DELTA: +0
PROJECTED DEPENDENCY DELTA: +0 production / +0 development
OFFICIAL BUILD NUMBER: NOT ASSIGNED
BASELINE: 3269/3269 PASSING (239 FILES, 983 SUITES) / MIGRATION ENTRIES 21 / PERMISSIONS 29 / ROLE MAPPINGS 55
PHASES: P0 PLAN + P1 CONFIGURATION + P2 RUNTIME SAFETY + P3 CI + P4 OPERATIONS + P5 DOCUMENTATION + P6 CLOSURE
BLOCKERS: NONE
READY FOR IMPLEMENTATION: YES

## §85 Next Safe Step

NEXT SAFE STEP: RELEASE HARDENING V1 PHASE 1 / ONLY AFTER PLAN REVIEW

(Phase 1 = Production Configuration Foundation, §65 — begins only after this plan is reviewed and approved. Any implementation attempt before that review is out of bounds.)

## §86 Structure Coverage Map (required plan structure → section)

§1–§10 identity, entry gate, predecessors, baseline, migration baseline, permissions baseline, freeze, scope, out-of-scope, round constraints · §11–§34 current-state audits (CI, gates, env, web env, CORS, headers, CSP, rate limiting, logging, redaction, errors, observability, health, shutdown, migration ops, backup, rollback, deployment docs, smoke, README, dependency audit, toolchain, checklist, debug/surface) · §35–§36 inventories · §37–§51 target contracts (architecture, env, CORS, headers, logging, health/shutdown, migration runner, CI, test-DB, docs map, deployment, backup, rollback, smoke, checklist) · §52–§63 decisions (provider, pinning, header impl, CSP, rate limiting, observability, audit disposition, migration, permissions, dependency delta, build policy, terminology) · §64–§76 execution (phase overview with hard stops, P1–P6 scopes/gates, order, new/modified/deleted inventories, tests, regression) · §77–§82 governance (risk matrix, blocker classification, required-vs-deferred, security constraints, provider decisions, blockers) · §83–§85 counts, verdict, next safe step.

READY FOR RELEASE HARDENING PLAN REVIEW
