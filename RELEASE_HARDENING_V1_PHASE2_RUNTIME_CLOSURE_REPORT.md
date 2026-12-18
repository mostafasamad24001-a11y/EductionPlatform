# RELEASE HARDENING V1 — PHASE 2 CLOSURE REPORT

**Phase:** P2 — Runtime Security + Operational Safety
**Authority:** `RELEASE-HARDENING-PLAN.md` (approved plan) — §64 hard stops, §66 P2 scope/gate, §40/§41/§42 target contracts, §72–§73 file inventories, §75 test inventory, §76 regression strategy
**Predecessor records:** `RELEASE_HARDENING_V1_PHASE1_CONFIG_CLOSURE_REPORT.md` (VALIDATED / CLOSED, blockers NONE, marker `READY FOR RELEASE HARDENING V1 PHASE 1 REVIEW`), `RELEASE-HARDENING-PLAN.md` (PENDING REVIEW — IMPLEMENTATION-READY), `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md`, `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (all read in full before work began)
**Date:** 2026-09-28 · **Commit base:** `2f856c3` (unchanged; nothing committed this phase) · **OFFICIAL BUILD NUMBER: NOT ASSIGNED**

---

## §1 Verdict Block

```
RELEASE HARDENING V1 PHASE 2: VALIDATED / CLOSED
SCOPE: RUNTIME SECURITY + OPERATIONAL SAFETY - security-header hook, logger options + redaction,
       shutdown module, readiness route, error-disclosure regression lock
NEW FILES: 8 (per §72) · MODIFIED FILES: 3 (per §73) · DELETED FILES: 0 (per §74)
EXISTING TESTS DELETED OR WEAKENED: 0 · NEW TESTS: +21 (all API)
GATES: typecheck 0 · lint 0 · build 0 · API 0 · DB 0 · WEB 0 · db:check 0 · db:generate 0
LIVE SMOKE (real socket, built artifact): 200/200/404 with all six headers, readiness 200 - OK
MIGRATION 0021 REQUIRED: NO — journal still 21 entries, 0021 ABSENT
PERMISSION DELTA: +0 (29) · ROLE-MAPPING DELTA: +0 (55)
DEPENDENCY DELTA: +0 production / +0 development (no install executed)
BLOCKERS: NONE
NEXT SAFE STEP: RELEASE HARDENING V1 PHASE 3 — PER APPROVED PLAN
```

---

## §2 Starting Baseline (fresh re-run at P2 start, this session)

Recorded by full sequential suite run BEFORE any P2 file was created or edited (`api_exit=0`, `db_exit=0`, `web_exit=0`):

| Suite | Pass/Total | Test files | Suites |
|---|---|---|---|
| API | 1577/1577 | 111 | 498 |
| DATABASE | 314/314 | 23 | 93 |
| WEB | 1418/1418 | 106 | 400 |
| **TOTAL** | **3309/3309** | **240** | **991** |

Identical to the P1 final totals. Migration journal 21 entries / latest `0020_neat_agent_brand`; permissions 29; role mappings 55 (student 11 / teacher 18 / admin 26); zero failures; no flake (known C4 `content.concurrency.integration.test.ts` passed).

---

## §3 What P2 Implemented (runtime contracts)

| Contract | File | Behavior |
|---|---|---|
| Security headers (§40) | `apps/api/src/plugins/security-headers.ts` (new) | `registerSecurityHeaders(app)` adds **one** root-level Fastify `onSend` hook that sets exactly six headers, each only when `reply.hasHeader(name)` is false (route-set values preserved). Zero new dependencies. |
| Security headers wiring | `apps/api/src/app.ts` (modified) | `registerSecurityHeaders(app)` called at `app.ts:136`, in the Global-plugins block **before any route registration** — Fastify copies the parent hook set into each child plugin context when that child is created, so the hook must exist before routes do. |
| Logger options (§41) | `apps/api/src/lib/logger-options.ts` (new) | Exports `REQUEST_ID_HEADER` (`"x-request-id"`), `REDACT_PATHS` (`req.headers.authorization`, `req.headers.cookie`, `res.headers['set-cookie']`), `LOG_CENSOR` (`[REDACTED]`), and `buildLoggerOptions(level)`. |
| Logger wiring | `apps/api/src/app.ts` (modified) | `logger: buildLoggerOptions(config.logLevel)` (`app.ts:63`) + `requestIdHeader: REQUEST_ID_HEADER` (`app.ts:64`); `genReqId` unchanged. Level still comes from P1's validated `LOG_LEVEL`. |
| Shutdown module (§42) | `apps/api/src/lib/shutdown.ts` (new) | `createShutdownController({ close, exit, log, forceExitMs? })` — single-flight guard, force-exit timer (default `SHUTDOWN_FORCE_EXIT_MS = 10_000`), success → exit 0, close rejection → error log + exit 1, second signal during drain → error log + immediate exit 1. `registerShutdownSignals(process, controller)` wires `SIGINT` + `SIGTERM`. |
| Shutdown wiring | `apps/api/src/server.ts` (modified) | Replaces the inline `shutdown` closure with the controller + signal registration (`server.ts:46-56`). `app.close()` semantics and the `onClose → closeDb()` hook in `app.ts` are untouched. |
| Readiness route (§42) | `apps/api/src/modules/health/health.routes.ts` (modified) | `GET /api/v1/health/ready` (`:76`) → `probeDatabaseReadiness()` = read-only `db.execute(sql\`select 1\`)` bounded to `READINESS_TIMEOUT_MS = 2_000` (`:16`, `:54`). Success → 200 `{status:"ready",timestamp}`; failure/timeout/sync throw → 503 `{status:"unavailable",timestamp}`; never 500, no diagnostics. Probe injectable via optional plugin options (`readinessProbe`) for tests; production default is the DB probe. |
| Health (unchanged) | `apps/api/src/modules/health/health.routes.ts` | The `GET /api/v1/health` handler body is byte-identical to the pre-phase file (git diff shows additions only: imports, new exports, new route, widened function signature). `health.test.ts` untouched (`git diff` empty) and green. |
| Error-disclosure lock (§21) | `apps/api/src/app.error-responses.test.ts` (new) | Freezes the existing handler: unknown → generic 500, Zod → 400 details, AppError passthrough, missing token → 401 `AUTH_MISSING_TOKEN`. **No handler logic changed** — `app.ts` diff contains no hunk between `setErrorHandler` (`:72`) and the Global-plugins block. |

---

## §4 Security-Header Contract (§40)

Set once on every response (unit-proven and live-proven on 200 / 400 / 404 / 500):

| Header | Value |
|---|---|
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `X-Frame-Options` | `DENY` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-site` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |

**Explicitly not set by the app** (asserted absent): `Strict-Transport-Security` (edge/TLS owner, §81), `Content-Security-Policy` (§55 deferral). No `@fastify/helmet`, no dependency.

**Evidence:**
- Unit: `plugins/security-headers.test.ts` — 5 cases through `buildApp` (200 `/api/v1/health`, 400 via the real error handler, 404 unknown path, 500 via the real error handler, route-set values preserved with the other four still applied).
- Live socket (built artifact, real HTTP): `/api/v1/health` 200, `/api/v1/health/ready` 200, `/api/v1/not-a-real-route` 404 — all six headers present on all three, `hsts: null`, `csp: null`.

---

## §5 Logging + Redaction Contract (§41)

- Options extracted exactly as specified: level from `LOG_LEVEL` (default `info`, P1-validated), `requestIdHeader: "x-request-id"`, three redaction paths, censor `[REDACTED]`.
- **Redaction proof design:** `pino` is not resolvable from `apps/api` (it is not a declared dependency — `require.resolve('pino')` → MODULE_NOT_FOUND), so the test builds the logger through Fastify with `stream` + `buildLoggerOptions()` into a memory stream. Fastify's default `req`/`res` serializers drop headers entirely, which would make a sentinel assertion vacuous; the test therefore passes identity-style serializers so the object reaches pino and **redaction** is what the assertion exercises. Non-vacuous by construction: the test also asserts the output contains `[REDACTED]`, which can only appear if a redaction path matched.
- Sentinels: `DO_NOT_LEAK_AUTH_TOKEN_SENTINEL`, `DO_NOT_LEAK_COOKIE_SECRET_SENTINEL`, `DO_NOT_LEAK_SET_COOKIE_SECRET_SENTINEL` — none appear in output (2 cases, §75).
- **Log volume / format accounting (§41 invariant):** normal-operation logging is unchanged — same JSON shape (`level,time,pid,hostname,reqId,req{method,url,host,remoteAddress},res{statusCode},responseTime,msg`) and the same happy-path line count (startup `API server listening ...` + one shutdown line). New lines are **error-level only on the three failure paths §24 requires to be visible**: close rejection, force-exit timeout, second signal during drain. Production `app.log.*` call sites: `app.ts:119` (unchanged error handler), `server.ts:39/41` (unchanged listen/failure), plus the shutdown module's injected-logger calls. No log aggregation, no SDK, no dependency.

---

## §6 Readiness + Shutdown Contracts (§42)

**Readiness**

| Probe outcome | Status | Body | Notes |
|---|---|---|---|
| resolves | 200 | `{status:"ready",timestamp}` | live-DB case measured 43 ms |
| rejects / times out (>2000 ms) / throws synchronously | 503 | `{status:"unavailable",timestamp}` | exact two-key body asserted; no message, no `postgres://`, no stack |

- Liveness `GET /api/v1/health` stays dependency-free and byte-identical (`version:"0.1.0"` still asserted by the untouched `health.test.ts`).
- Unauthenticated endpoint inventory moves **1 → 2**: `GET /api/v1/health` plus the plan-mandated `GET /api/v1/health/ready` (read-only `SELECT 1`, no side effects). Verified: `health.routes.ts` is the only production route file containing `app.<verb>(` with no `preHandler` (2 routes); every other production route file carries an auth chain (directly or via `route-base` constants such as `manageBase`).
- Route re-scan: production route declarations **166 → 167**, the single addition being `/api/v1/health/ready`; only `health.routes.ts` was modified among route files.

**Shutdown**

| Event | Log | Exit |
|---|---|---|
| first `SIGINT`/`SIGTERM` | info `"<signal> received - draining connections"` | `app.close()` → 0 |
| `close()` rejects | error `"Shutdown failed - <name>: <message>"` | 1 |
| drain > 10 000 ms | error `"Shutdown still draining after 10000ms - force exit"` | 1 (forced) |
| second signal during drain | error `"Second <signal> received during shutdown - exiting immediately"` | 1, immediately, `close()` not re-entered |

- 5 unit cases cover exit 0 / exit 1 / force-exit / second-signal fast path / registration + single-flight idempotency (both handlers asserted).
- **Platform note:** on this Windows host a child process does not receive `SIGINT`/`SIGTERM` as a Node signal event (`child.kill('SIGINT'|'SIGTERM')` probe: child terminated with `signal` set and the JS handler never ran). Signal *handling* is therefore verified at module level (5 unit cases) and the wiring is verified by inspection of `server.ts:46-56`; process-level signal verification is a P3 CI (Linux runner) candidate, consistent with §75 assigning process-level verifications to P3/P4.

---

## §7 Error-Disclosure Lock (§21)

| Case | Locked behavior |
|---|---|
| unknown error | 500 with exactly `{success:false,error:{code:"INTERNAL_ERROR",message:"Internal server error"}}`; payload contains no sentinel (`LEAK_INTERNAL_DETAIL_SENTINEL`), no `SELECT`, no `password`, no `stack`, no stack frame |
| Zod | 400 `{code:"VALIDATION_ERROR",message:"Request validation failed",details:[{path,message}]}` |
| AppError passthrough | 404 `{code:"WIDGET_NOT_FOUND",message:"Widget not found"}` with the class's own status/code/message |
| missing token | 401 `{code:"AUTH_MISSING_TOKEN",message:"Authentication required"}` |

The handler body is unchanged (no diff hunk in `app.ts` between `setErrorHandler` and the plugin block); existing error suites (`app-errors.test.ts`, `map-pg-error.test.ts`, auth suites) remain green inside the full API run.

---

## §8 New Test Inventory (plan §66/§75 — all implemented)

| File | Cases | Plan ref |
|---|---|---|
| `apps/api/src/plugins/security-headers.test.ts` | 5 — four status classes + no-clobber (plus HSTS/CSP-absent assertions inside the 200 case) | §75 "Security headers: 5" |
| `apps/api/src/lib/logger-options.test.ts` | 3 — structure (level/paths/censor/request-id header) + token absent + cookie/set-cookie absent | §75 "Redaction: 2" + §19 structure gate |
| `apps/api/src/lib/shutdown.test.ts` | 5 — success/exit 0, rejection/exit 1, 10 s force-exit, second-signal fast path, registration + idempotency | §75 "Shutdown: 5" |
| `apps/api/src/modules/health/health.readiness.test.ts` | 4 — ready 200, unavailable 503, never 500 (sync throw), guarded live 200 | §66 lists 4 (superset of §75's 3) |
| `apps/api/src/app.error-responses.test.ts` | 4 — unknown 500, Zod 400, AppError passthrough, missing token 401 | §75 "Error-disclosure lock: 4" |
| **Total** | **+21** | |

No existing test file was edited or deleted: `health.test.ts` diff is empty; `git status` shows no other test file modified by this phase.

---

## §9 Test Arithmetic

| Suite | Before | After | Δ tests | Δ files | Δ suites |
|---|---|---|---|---|---|
| API | 1577/1577 (111 f, 498 s) | **1598/1598** (116 f, 509 s) | +21 | +5 | +11 |
| DATABASE | 314/314 (23 f, 93 s) | **314/314** (23 f, 93 s) | +0 | +0 | +0 |
| WEB | 1418/1418 (106 f, 400 s) | **1418/1418** (106 f, 400 s) | +0 | +0 | +0 |
| **TOTAL** | 3309/3309 (240 f, 991 s) | **3330/3330 (245 f, 1002 s)** | **+21** | **+5** | **+11** |

Pass counts rose, never fell; file/suite counts rose, never fell (§76). 0 failed. No flake encountered; no test re-run needed. (Suites = vitest `numTotalTestSuites`, the same metric recorded at P1: files + describe blocks — +5 files +6 describes = +11.)

---

## §10 Gate Results (plan §66/§76 — executed this session, final tree)

| # | Gate | Command | Exit |
|---|---|---|---|
| 1 | Typecheck (all 4 workspaces) | `pnpm run typecheck` | **0** |
| 2 | Lint (all 4 workspaces) | `pnpm run lint` | **0** |
| 3 | Build (shared + all) | `pnpm run build` | **0** |
| 4 | API suite (first) | `pnpm --filter @education-template/api run test` | **0** — 1598/1598 |
| 5 | DATABASE suite (second) | `pnpm --filter @education-template/database run db:test` | **0** — 314/314 |
| 6 | WEB suite (third) | `pnpm --filter @education-template/web run test` | **0** — 1418/1418 |
| 7 | Schema check | `pnpm run db:check` | **0** — "Everything's fine" |
| 8 | Schema generate (no drift) | `pnpm run db:generate` | **0** — "No schema changes, nothing to migrate" |

Suites ran strictly API → DB → WEB, never concurrent. Focused runs of the five new test files preceded the full suites (all green).

**Live smoke (extra, built artifact `node apps/api/dist/server.js`, real socket, exit 0):**

```
/api/v1/health          200  nosniff, no-referrer, DENY, same-origin, same-site, Permissions-Policy  | hsts: null, csp: null
                        body {"status":"ok","timestamp":...,"version":"0.1.0"}
/api/v1/health/ready    200  (same six headers)                                                     | hsts: null, csp: null
                        body {"status":"ready","timestamp":...}     (real SELECT 1, 43 ms)
/api/v1/not-a-real-route 404 (same six headers)                                                      | hsts: null, csp: null
SMOKE_RESULT: OK
```

Boot log confirms `API server listening on http://0.0.0.0:3001` and per-request lines unchanged.

---

## §11 Migration State

- `packages/database/drizzle/meta/_journal.json`: **21 entries**, latest `0020_neat_agent_brand`, idx 20 — unchanged.
- `packages/database/drizzle/*.sql`: **21 files**; `0021*` **ABSENT**; no 0021 snapshot.
- `db:check` and `db:generate` both exit 0 after all P2 changes; generate produced **no new migration** (verified again after the final edit: sql files 21 → 21, journal file not rewritten). `MIGRATION 0021 REQUIRED: NO` upheld.

## §12 Permission State

- **29 permissions / 55 role mappings (student 11 / teacher 18 / admin 26)** — enforced live by the DB suite sentinels (`rbac.db.test.ts`, `audit-migration.db.test.ts`), green inside this run's 314/314. No seed, schema, permission, or role-mapping file touched by P2.
- `PERMISSION DELTA: +0` · `ROLE-MAPPING DELTA: +0`.

## §13 Dependency State

- **No `pnpm add` / `pnpm install` executed in P2.** Manifest and lockfile mtimes pre-date this phase (`pnpm-lock.yaml` 2026-09-17, `apps/web/package.json` 2026-09-17, `packages/database/package.json` 2026-09-27, all others earlier); every file P2 created or edited is source-only.
- **DELTA: +0 production / +0 development.** All new functionality uses existing dependencies only: `fastify` (hooks, inject), `pino` (via Fastify options), `drizzle-orm` (`sql`), `zod`, `dotenv` (test guard). No `fastify-plugin`, no helmet, no rate limiter, no SDK.

## §14 File Inventory (plan §72–§74 audit)

**P2's own delta — exactly 11 files:**

| Class | File |
|---|---|
| NEW (8) | `apps/api/src/plugins/security-headers.ts`, `apps/api/src/plugins/security-headers.test.ts`, `apps/api/src/lib/logger-options.ts`, `apps/api/src/lib/logger-options.test.ts`, `apps/api/src/lib/shutdown.ts`, `apps/api/src/lib/shutdown.test.ts`, `apps/api/src/modules/health/health.readiness.test.ts`, `apps/api/src/app.error-responses.test.ts` |
| MODIFIED (3) | `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/modules/health/health.routes.ts` |
| DELETED (0) | — |

Exactly the P2 rows of §72 (8 files) and §73 (3 files); no file outside them was created, edited, or deleted by this phase.

**Git state:** 323 entries at P2 start (137 `M` + 1 `D` + 185 `??`, the P1 report included) → **331 after P2 code** (138 `M` + 1 `D` + 192 `??`) → 332 including this report. Delta = +1 tracked modification (`health.routes.ts`, previously clean) + 7 untracked paths covering the 8 new files (`apps/api/src/plugins/` collapses to one entry). The pre-existing dirty surface (feature-round files never committed since `2f856c3`, and the pre-P2 edits to `app.ts`/`server.ts` made by P1) was not created by this phase.

## §15 Out-of-Scope Proof (plan §64 P2 hard stops — nothing beyond them)

| Forbidden in P2 | Evidence |
|---|---|
| Rate limiting | No limiter code, no `@fastify/rate-limit` (deferred, §56) |
| Monitoring / telemetry SDK | 0 references to prom-client/OpenTelemetry/Sentry; no dependency (§57) |
| Changes to the existing health route/test | `health.test.ts` diff empty; `/api/v1/health` handler body byte-identical (§23) |
| Log format changes beyond redaction/level | Same JSON fields and same happy-path line count (§5); only §24-mandated failure-path error lines added |
| New dependencies / lockfile edits | §13; no install executed |
| CI (`.github/`, `.nvmrc`) | Not created — P3 |
| Deployment docs, runbooks, backup/restore, smoke script | Not created — P4 |
| README, `.env.example`, release checklist | Not touched — P5 |
| Migration / journal edits | §11 — 21 entries, 0021 absent |
| Schema / permission / role-mapping changes | §12 — 29 / 55 unchanged |
| `trustProxy` change | Not touched (`Fastify({...})` gained only logger options) |
| CSP or HSTS from the app | Asserted absent (§40) |
| Test weakening / deletion | 0; counts only rose (§9) |
| Version / build-number change | `version:"0.1.0"` unchanged; `OFFICIAL BUILD NUMBER: NOT ASSIGNED` |
| Secret material in responses | Readiness 503 body is a fixed two-key shape; error 500 body is the fixed generic envelope — both locked by tests |

## §16 Deviations and Decisions

| # | Item | Plan ref | Classification | Impact |
|---|---|---|---|---|
| D1 | Security headers registered via a direct `registerSecurityHeaders(app)` call on the root instance instead of `app.register(plugin)` | §40 "single onSend-style hook" | Implementation choice **within** the contract: a Fastify plugin gets its own encapsulated hook set (child contexts copy the parent's hooks at creation), and `fastify-plugin` is not a declared dependency (+0 deps is absolute) | Hook behavior identical; guarantees every route (and the default 404) receives the headers — proven live |
| D2 | Readiness probe injected through optional `healthRoutes` plugin options | §23 "stubbed-check unit tests" | Test seam, no production branch | Production path always runs `select 1`; tests never touch a DB for the stubbed cases |
| D3 | Readiness response not re-validated with zod (liveness keeps `healthCheckResponseSchema.parse`) | §42 "never throws a 500" | Deliberate | A self-validation bug could only ever produce a 500 on the availability path; the response is a two-key literal |
| D4 | Force-exit timer is not `unref()`'d and is cleared when `close()` settles | §42 "force-exit timer at 10s" | Correctness choice | Guarantees the 10 s budget actually fires while a drain hangs; no lingering timer after a clean close |
| D5 | Forced exit and close failure exit **1**; success exits 0 | §42 | Per-plan (rejection → exit 1); force-exit code not specified | Orchestrators see an abnormal code when the drain did not complete |
| D6 | Successful shutdown emits exactly **one** info line (the drain message), matching the pre-phase single line | §41 "same 4 application log lines" | Volume invariant honored | Happy-path log volume unchanged; extra lines are error-level only on §24's failure paths |
| D7 | Redaction test creates the logger through Fastify with identity-style serializers | §41 "memory-stream pino instance" | Test design | pino is not directly resolvable from `apps/api`; identity serializers ensure the assertion proves redaction rather than Fastify's header-dropping default serializers |
| D8 | The 401 case throws `MissingTokenError` through the real error handler rather than calling a real authenticated route | §21 "missing token → 401 with its code" | Determinism | `requireIdentity` checks `SUPABASE_URL` **before** parsing the bearer token (`require-identity.ts:51` vs `:57`), so a route-level 401 assertion would depend on ambient env; the handler contract is what §21 targets, and the preHandler itself is covered by `require-supabase-identity.test.ts` |
| D9 | Live readiness case points `process.env.DATABASE_URL` at `TEST_DATABASE_URL` for that file only (restored in `afterAll`) | §23 "uses the existing TEST_DATABASE_URL guards" | Per-plan | Same guard pair as the five existing live suites (`TEST_DATABASE_URL` + `DB_TEST_CONFIRMATION=development`); the shared pool reads `DATABASE_URL`, so the probe is proven against the confirmed test database |
| D10 | Process-level signal delivery not exercised on this host | §42 / §75 | Platform limitation (documented, not worked around) | See §6 platform note; module behavior fully unit-tested and wiring is three lines in `server.ts` |

## §17 Blockers

**None.** No missing prerequisite, no failed gate, no environment blocker. One routine fix during development: the security-header test helper parameter was widened from `Record<string, string | string[] | undefined>` to `Record<string, number | string | string[] | undefined>` to match Fastify's `OutgoingHttpHeaders` type — typecheck green afterwards, not a blocker.

## §18 Next Safe Step

`RELEASE HARDENING V1 PHASE 3 — PER APPROVED PLAN` (§67: `.github/workflows/ci.yml`, `.nvmrc`, root `package.json` serialized `test` script — from this point every change is CI-gated). P2's validated runtime surface (security-header hook, logger options/redaction, `lib/shutdown.ts`, `GET /api/v1/health/ready`, error-disclosure lock) is what P3's pipeline will gate and P4's deployment docs will reference.

---

FINAL TEST TOTALS: 3330/3330 PASSING — API 1598/1598 (116 FILES, 509 SUITES), DATABASE 314/314 (23 FILES, 93 SUITES), WEB 1418/1418 (106 FILES, 400 SUITES), TOTAL 3330/3330 (245 FILES, 1002 SUITES), 0 FAILURES

READY FOR RELEASE HARDENING V1 PHASE 2 REVIEW
