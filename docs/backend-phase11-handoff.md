# Backend Completion Program — Phase 11 Handoff

**Status:** PHASE 11 — COMPLETE (repository and local-development scope only)  
**Date:** 2026-11-25  
**Final audit / database stage:** NOT STARTED

This handoff records repository evidence and local checks. It is not a
production-readiness certification. No production database, provider, storage
bucket, secret, deployment, or infrastructure was accessed or changed.

## Scope and safety

- No application schema, migration, constraint, index, RLS policy, or role
  source was changed.
- A fresh disposable PostgreSQL database on `127.0.0.1:55432` was used for the
  full database test suites. All test commands received explicit loopback
  `DATABASE_URL`, `DATABASE_MIGRATION_URL`, and `TEST_DATABASE_URL` values;
  the existing development database was not the test target.
- The fresh test database received the existing 47 migration files and the
  canonical system seed only. It did not receive demo tenant data. No test
  database was dropped.
- Provider behavior was validated with local mocks/fakes and source-backed
  timeouts only. No live email, storage, auth, or other provider request was
  made.
- No Git add/commit/push, deploy, production migration, or external service
  setup was performed.

## Prior-phase handoff inventory

| Available record | What it actually covers |
|---|---|
| [`deployment.md`](deployment.md) | Runtime environment contract, migration and rollout ownership, health checks, logging, startup/shutdown, smoke, and external production dependencies. Its Phase 11 rate-limit and worker configuration rows were updated during this work. |
| [`database-backup-restore.md`](database-backup-restore.md) | Provider-neutral local restore evidence and the boundary between that drill and production backup provisioning. |
| [`rollback.md`](rollback.md) | Provider-neutral rollback and forward-fix procedure. |
| `RELEASE_HARDENING_V1_PHASE4_OPERATIONS_CLOSURE_REPORT.md` | Historical release-hardening evidence; not treated as a current Phase 11 report. |
| Previous Phase 10 chat handoff | The prior conversation reported Phase 10.5 verification and the Phase 11 readiness token. No durable Phase 10 closure report was found in the workspace. |

No per-phase Phase 0–9 completion ledger or consolidated backend dependency
ledger was present in the repository. This document records the current
Phase 11 findings without inventing historical phase results.

## Runtime and operations matrix

| Area | Repository behavior | Phase 11 result and known limit |
|---|---|---|
| Startup | The entry point validates configuration, builds Fastify, listens, then starts the optional due-work worker. | Startup failures now stop any started worker, close Fastify and its registered resources, log only a safe error type/code (or a key-only configuration message), and exit with code 1 instead of terminating before cleanup. An occupied-port test confirmed `EADDRINUSE` cleanup. |
| Shutdown | SIGINT/SIGTERM use the existing single-flight shutdown controller; the worker stops before the Fastify app and database pool close. A 10-second force-exit bound is already present. | Existing controller and shutdown tests passed in the full suite. |
| PostgreSQL pool | One lazy process-level client; defaults are max 10 connections, 30-second idle timeout, and 10-second connection timeout. Pool max is validated from 1–100. Runtime uses `DATABASE_URL`, never the migration credential. | No pool-per-request pattern was found. Production total connections still depend on the unselected instance count and database budget. |
| Liveness/readiness | `/api/v1/health` is process-only. `/api/v1/health/ready` runs `SELECT 1`, returns 503 on failure, and bounds the response wait to 2 seconds. | The timeout does not cancel the underlying PostgreSQL query. Keep readiness probe frequency conservative; provider-level saturation behavior was not tested. |
| Due-work worker | Disabled by default in development/test and enabled by default in production; default poll interval 15 seconds and batch size 25, bounded to 1–300 seconds and 1–100 items. Work is claimed using database leases. | The worker is in-process and relies on the database for cross-process claiming. `REMINDER_POLICIES` is empty, so no production reminder schedule is active. |
| Outbound providers | Email is disabled unless selected; Resend requests have a default 10-second timeout (configurable 1–20 seconds). Supabase Storage requests have a 30-second timeout. | These are source/config checks and mock tests only; no credentials or live provider behavior were tested. |
| Rate limits | Defaults: general 300/minute by IP; auth-sensitive 20/minute by IP; mutations 60/minute by principal; expensive operations 30/minute by principal; realtime connects 10/minute by principal; storage operations 30/minute. Local stores are bounded to 5,000 keys per process. | Production now fails startup if `RATE_LIMIT_ENABLED=false`. Numeric overrides require positive safe integers. Trusted proxy hops remain opt-in and are bounded to 1–16; the actual production proxy chain is not selected. Limits are process-local, not shared across API instances. |
| Realtime | Authenticated tenant-scoped SSE, 25-second heartbeat and membership revalidation, maximum 8 subscriptions per identity. The event hub is process-local. | A saturated stream now closes and unregisters rather than continuing to buffer for a slow client. There is no global connection cap or cross-instance fan-out; multi-instance delivery is not claimed. |
| Logging/telemetry | Structured Pino logs, request IDs, response timing, redaction for auth/cookie headers and selected sensitive URL/error values. | No metrics, tracing, error-tracking, alerting, or monitoring vendor is configured. No provider choice was made. |

The environment catalog is maintained in
[`deployment.md` §2](deployment.md#2-environment-contract) and `.env.example`.
The catalog now includes worker controls and all rate-limit control families;
validation remains in the modules that own those settings.

## Dependency and security findings

The dependency review found two moderate advisories in the lockfile:

| Advisory path | Current state | Assessment |
|---|---|---|
| CVE-2026-118773: `glob` | Updated the API path to `@fastify/static` 10.1.12 and `glob` 14.0.6 (fixed range begins at 14.0.2). | The API's static UI path is on the fixed major line. |
| CVE-2026-118764: `minimatch` | Updated the ESLint parser path with `typescript-eslint` 8.74.0, resolving to `minimatch` 11.0.9 (fixed range begins at 11.0.1). | The development lint path is on the fixed major line. |
| `@capacitor/cli` 8.6.0 → `rimraf` 6.1.3 → `glob` 13.0.6 → `minimatch` 10.2.6 | Both CVEs remain in the web development-tool dependency tree. | The advisories require attacker-controlled glob patterns; no direct app import or user-controlled glob route was found. A major override would cross the parent package's declared range, so this path is disclosed rather than force-overridden. Reassess before release. |

Final scan results:

- Dependency audit: 0 critical, 0 high, 2 moderate, 0 low.
- SAST: 0 findings; scan complete.
- HoundDog: 10 low heuristic flags in `scripts/local-smoke.mjs`. They point to
  the local synthetic persona login/assertion flow and email-shaped fixture
  values written only in test failure messages; the script does not send email.

The package manager also reported existing deprecation notices for ESLint
9.39.5 and several transitive test/build packages. These were not upgraded
across major versions in this task.

## Verification results

| Check | Result |
|---|---|
| Full workspace tests | PASS — API 188 files / 3,481 tests; database unit 5 / 92; database integration 32 / 489; web 183 / 2,085. Total: 408 files / 6,147 tests. |
| Workspace typecheck | PASS — API, web, database, shared. |
| Workspace lint | PASS — API, web, database, shared. |
| Workspace build | PASS with the explicit local native-development target (`VITE_AUTH_MODE=local`, `VITE_BUILD_TARGET=development`). API, database, shared, and web builds completed. |
| Default hosted production web build | NOT RUN. The workspace `.env` selects local auth; hosted builds require real HTTPS API/Supabase settings. No placeholder provider credentials were used. |
| `db:check` | PASS with three existing migration-journal timestamp-order warnings: 0030, 0043, and 0045. The warnings were not “fixed” by rewriting migration history. |
| Read-only local smoke | PASS — liveness 200, readiness 200, unauthenticated protected route 401, web root 200. |
| Startup failure check | PASS — an occupied loopback port produced a safe `EADDRINUSE` log, app cleanup, and exit code 1. |
| Preview check | PASS — public `/login` rendered after workflow restart; browser console showed no application errors. Signed-in pages were not opened. |

### Local response sample

After five warm-ups per endpoint, 30 sequential loopback GET requests were
measured against the running Replit development API. All 30 responses per
endpoint were 200:

| Endpoint | p50 | p95 | Maximum |
|---|---:|---:|---:|
| `/api/v1/health` | 1.85 ms | 5.00 ms | 9.46 ms |
| `/api/v1/health/ready` | 1.70 ms | 3.20 ms | 7.30 ms |

This is a small local health/readiness sample, not a production or business
query benchmark. p99, production capacity, concurrent-user limits, and
representative academic-report latency were **NOT MEASURED**. No source-defined
latency budget or SLA was found. The web build's largest JavaScript chunk was
818.62 kB minified / 235.04 kB gzip, above Vite's generic 500 kB advisory;
there is no approved product bundle budget.

## External dependencies still required before production

These are explicit release/operator decisions, not repository work completed
here:

1. Select and verify the hosting provider, region, public API/web origins,
   TLS termination, process signal behavior, and production instance count.
2. Verify the production PostgreSQL role is not superuser, does not have
   `BYPASSRLS`, and does not own tenant tables whose policies are not forced;
   no production role or database was inspected.
3. Select and configure the production Supabase Auth and private Storage
   project/bucket, callbacks, allowed origins, and service credentials.
4. Decide production email delivery and sender identity; it remains disabled
   unless explicitly configured.
5. Provision provider-backed database and object-storage backups, retention,
   restore destination, and recovery targets. RTO/RPO remain undefined.
6. Decide whether multi-instance rate-limit state and realtime fan-out need a
   shared service before scaling beyond a single API process.
7. Select monitoring, alerting, and error-tracking providers or explicitly
   accept logs-only operations.
8. Run the release pipeline using the repository's pinned Node `24.16.0`.
   This Phase 11 workspace ran Node `24.22.3` and pnpm `9.15.4` (the repository
   pins pnpm `9.15.4`); exact Node-pin parity was not available here.

## Handoff decision

**READY FOR FINAL BACKEND AUDIT — BACKEND APPLICATION LAYER**

This handoff does not start that audit, the database stage, or a production
release. The remaining moderate development-tool dependency path and all
external production dependencies above must remain visible to the next review.
