# RELEASE HARDENING V1 — PHASE 1 CLOSURE REPORT

**Phase:** P1 — Production Configuration Foundation
**Authority:** `RELEASE-HARDENING-PLAN.md` (approved plan) — §64 hard stops, §65 P1 scope/gate, §72–§73 file inventories, §75 test inventory, §76 regression strategy
**Predecessor records:** `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md`, `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (both read in full before work began)
**Date:** 2026-09-28 · **Commit base:** `2f856c3` (single commit, 520 tracked files) · **OFFICIAL BUILD NUMBER: NOT ASSIGNED**

---

## §1 Verdict Block

```
RELEASE HARDENING V1 PHASE 1: VALIDATED / CLOSED
SCOPE: CONFIGURATION FOUNDATION — env validation, fail-closed CORS, LOG_LEVEL, web base-URL guard
NEW FILES: 2 (per plan §72) · MODIFIED FILES: 4 (per plan §73) · DELETED FILES: 0
EXISTING TESTS DELETED OR WEAKENED: 0 · NEW TESTS: +40 (36 API + 4 Web)
GATES: typecheck 0 · lint 0 · build 0 · API 0 · DB 0 · WEB 0 · db:check 0 · db:generate 0
MIGRATION 0021 REQUIRED: NO — journal still 21 entries, 0021 ABSENT
PERMISSION DELTA: +0 (29) · ROLE-MAPPING DELTA: +0 (55)
DEPENDENCY DELTA: +0 production / +0 development (no install executed)
BLOCKERS: NONE
NEXT SAFE STEP: RELEASE HARDENING V1 PHASE 2 — PER APPROVED PLAN
```

---

## §2 Starting Baseline (fresh re-run at P1 start, this session)

Recorded by full sequential suite run BEFORE any file was created or edited (`api_exit=0`, `db_exit=0`, `web_exit=0`):

| Suite | Pass/Total | Test files | Suites |
|---|---|---|---|
| API | 1541/1541 | 110 | 491 |
| DATABASE | 314/314 | 23 | 93 |
| WEB | 1414/1414 | 106 | 399 |
| **TOTAL** | **3269/3269** | **239** | **983** |

Matches plan §4/§83 exactly. All inherited pin values re-confirmed: migration journal 21 entries / latest `0020_neat_agent_brand`; permissions 29; role mappings 55 (student 11 / teacher 18 / admin 26); health `version:"0.1.0"` (test green); zero failures, no flake encountered (known C4 `content.concurrency.integration.test.ts` passed).

---

## §3 What P1 Implemented (configuration architecture)

| Piece | File | Behavior |
|---|---|---|
| Config module | `apps/api/src/config/env.ts` (new) | `resolveConfig(env)` — pure, Zod-validated, given an env object (never mutates `process.env`). Returns `AppConfig { mode, port, host, corsOrigin, logLevel }` — a deliberately **secret-free** shape. Throws `ConfigurationError` whose message names the offending key only. |
| Fail-fast entry | `apps/api/src/server.ts` | `resolveStartupConfig()` runs before anything else: `ConfigurationError` → `console.error("Configuration error: <key-only message>")` → `process.exit(1)`. Validated `config.port`/`config.host` replace raw `Number(process.env...)` reads. Listen/shutdown logic otherwise byte-identical. |
| App wiring | `apps/api/src/app.ts` | `buildApp(config: AppConfig = resolveConfig(process.env))` — server passes the already-resolved config (validation runs once at startup); tests may inject a resolved config with no `process.env` mutation. Logger level and CORS origin both read from config. |
| Web guard | `apps/web/src/lib/api-client.ts` | Exported pure `resolveApiBaseUrl(value, isDev)`: explicit value wins; dev keeps `http://localhost:3001/api/v1` fallback; production (non-dev) throws at module load naming `VITE_API_BASE_URL` — mirrors the existing `validateEnvironment()` pattern in `supabase.ts`; throw executes at runtime boot of the built app, not during `vite build` (plan §38). |

Documented raw-process-env exceptions (unchanged, per plan §35): `packages/database` `parseDatabaseConfig(process.env)` (lazy, first DB use), `content-storage.adapter` module-level `SUPABASE_*` reads (presence of format checks untouched), root `.env` is never auto-loaded — the server entry loads no dotenv. `PLATFORM_ADMIN_APPLICATION_USER_ID` re-grepped: seed-command-only, read nowhere by the API server, correctly **not** added to the startup contract.

## §4 Fail-Fast Matrix (exercised by tests, §10)

| NODE_ENV | API_CORS_ORIGIN | SUPABASE_URL | SERVICE_ROLE_KEY | DATABASE_URL | Outcome |
|---|---|---|---|---|---|
| unset / blank | absent | ignored | ignored | ignored | Boots — development defaults |
| `test` | absent | absent | absent | absent | Boots — same defaults (neutral; no new required keys) |
| `production` | absent | present | present | present | `ConfigurationError` naming `API_CORS_ORIGIN` |
| `production` | invalid ×6 forms | present | present | present | `ConfigurationError` naming `API_CORS_ORIGIN`; value never echoed |
| `production` | valid | absent | present | present | `ConfigurationError` naming `SUPABASE_URL` |
| `production` | valid | present | absent | present | `ConfigurationError` naming `SUPABASE_SERVICE_ROLE_KEY` |
| `production` | valid | present | present | absent | `ConfigurationError` naming `DATABASE_URL` (no connection string/secret fragments) |
| `production` | valid | present | present | present | Boots; config object contains only the 5 safe keys |
| any mode | `*`, `ftp://`, path, query, credentials | — | — | — | Rejected in **all** modes (plan §39: no wildcard in any mode) |

Also validated in all modes: `API_PORT` (integer 1–65535, default 3001), `API_HOST` (non-empty, default `0.0.0.0`), `LOG_LEVEL` (enum `fatal|error|warn|info|debug|trace`, default `info`) — each failure names its key only. Blank optional values are treated as unset (§16 D3).

## §5 Environment Contract (no values — names and rules only)

| Key | Read by | Modes | P1 rule |
|---|---|---|---|
| `NODE_ENV` | P1 (new) | all | Mode selector; unset/blank → development; must be `development\|test\|production` |
| `API_CORS_ORIGIN` | app.ts via config | all | Production **required**; valid http(s) origin (no path/query/credentials/wildcard), normalized to `URL.origin`; dev/test default `http://localhost:5173`; validated whenever present |
| `API_PORT` | server.ts via config | all | Optional, integer 1–65535, default 3001 |
| `API_HOST` | server.ts via config | all | Optional non-empty, default `0.0.0.0` |
| `LOG_LEVEL` | app.ts via config | all | Optional, default `info`, validated enum |
| `SUPABASE_URL` | runtime modules (unchanged) | production | **Presence required at startup**; dev/test unchanged (lazy until first use) |
| `SUPABASE_SERVICE_ROLE_KEY` | content-storage (unchanged) | production | **Presence required at startup**; dev/test unchanged |
| `DATABASE_URL` | `database.ts` (unchanged lazy parse) | production | **Presence required at startup** (moves from lazy to startup in production only); dev/test lazy path untouched |
| `VITE_API_BASE_URL` | web api-client | build/runtime | Present → used; dev → localhost fallback; production boot throws naming the key |
| `DATABASE_MIGRATION_URL`, `TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION`, `SUPABASE_STORAGE_BUCKET`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `PLATFORM_ADMIN_APPLICATION_USER_ID` | existing readers | — | **Unchanged** (tooling/test-guard/seed-only; not part of the API startup contract) |

## §6 CORS Contract (plan §39)

- Registration is now `origin: [config.corsOrigin]` with `credentials: true` retained unchanged.
- Allowed origin (exact string equality) → `access-control-allow-origin` echoes the configured origin, `access-control-allow-credentials: true` (inject-proven).
- Disallowed origin → **no** `access-control-allow-origin` header, response still 200.
- No `Origin` header → 200, no `access-control-allow-origin` (CORS is not authentication).
- Development/test default remains `http://localhost:5173` (zero behavior diff for the existing suites).
- Implementation note (§16 D1): `@fastify/cors@11.3.0` emits a fixed `ACAO` on every response when `origin` is a plain string (source: `getAccessControlAllowOriginHeader`), which cannot satisfy §39's "disallowed → no header" rule; the single-member array form reflects only exact matches. Allowed-origin header values are identical to before; `Vary: Origin` is now added (HTTP cache correctness).

## §7 Secret-Safety Rules (enforced by tests)

1. Every `ConfigurationError` message contains the **key name only** — never the offending value, never connection strings, never secrets (asserted per case with a `DO_NOT_LEAK_TEST_SECRET` sentinel, `postgres://`, and `password` non-containment checks).
2. The returned `AppConfig` key set is frozen to `corsOrigin, host, logLevel, mode, port` (asserted); serialized config asserted to contain no sentinel and no `postgres://`.
3. No new logging introduced; startup log line contains host/port only.
4. Test data synthetic (`example.com` / `db.internal` hosts); no production data anywhere; `.env` untouched and still git-ignored; no network egress added.

## §8 New Test Inventory (plan §65/§75 logical cases — all implemented)

**`apps/api/src/config/env.test.ts` (new, 36 tests):**
- Mode: unset → development; blank → development; `test` accepted; unknown → error naming `NODE_ENV` (value not echoed) — 4.
- Dev/test defaults: full `toEqual` default object; test mode neutral — 2.
- `API_CORS_ORIGIN`: production-missing names key; 6 invalid forms rejected without echoing value; valid origin normalized; dev accepts explicit value; wildcard rejected in development too — 10.
- Production keys: missing `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` / `DATABASE_URL` each named, no sentinel leak; valid production resolves to a secret-free 5-key config — 4.
- `API_PORT`/`API_HOST`/`LOG_LEVEL`: explicit values used; 5 invalid ports rejected without echo; blanks → defaults; custom level applied; 3 invalid levels rejected without echo — 11.
- `buildApp` wiring: default-origin echo; production boots + configured-origin echo; disallowed origin → no header; no-Origin request → 200; `LOG_LEVEL=debug` reaches `app.log.level` — 5.

**`apps/web/src/lib/api-client.test.ts` (modified — 13 existing tests untouched, 4 appended):**
- present value used in production; dev fallback kept; blank treated as unset; production throw names `VITE_API_BASE_URL` — 4.

Existing test files otherwise untouched: 0 deletions, 0 assertion changes (plan §64/§75 hard stop honored).

## §9 Test Arithmetic

| Suite | Before | After | Δ tests | Δ files | Δ suites |
|---|---|---|---|---|---|
| API | 1541/1541 (110 f, 491 s) | **1577/1577** (111 f, 498 s) | +36 | +1 | +7 |
| DATABASE | 314/314 (23 f, 93 s) | **314/314** (23 f, 93 s) | +0 | +0 | +0 |
| WEB | 1414/1414 (106 f, 399 s) | **1418/1418** (106 f, 400 s) | +4 | +0 | +1 |
| **TOTAL** | 3269/3269 (239 f, 983 s) | **3309/3309 (240 f, 991 s)** | **+40** | **+1** | **+8** |

Pass counts rose, never fell; file/suite counts rose, never fell (plan §76). 0 failed. No flake encountered; no test re-run needed.

## §10 Gate Results (plan §65/§76 — executed this session)

| # | Gate | Command | Exit |
|---|---|---|---|
| 1 | Typecheck (all 4 workspaces) | `pnpm run typecheck` | **0** |
| 2 | Lint (all 4 workspaces) | `pnpm run lint` | **0** |
| 3 | Build (shared + all) | `pnpm run build` | **0** |
| 4 | API suite (first) | `pnpm --filter @education-template/api run test` | **0** |
| 5 | DATABASE suite (second) | `pnpm --filter @education-template/database run db:test` | **0** |
| 6 | WEB suite (third) | `pnpm --filter @education-template/web run test` | **0** |
| 7 | Schema check | `pnpm --filter @education-template/database run db:check` | **0** |
| 8 | Schema generate (no drift) | `pnpm --filter @education-template/database run db:generate` | **0** |

Suites ran strictly API → DB → WEB, never concurrent. Focused runs of the two new/extended test files preceded the full suites (36/36 and 17/17 green).

## §11 Migration State

- `packages/database/drizzle/meta/_journal.json`: **21 entries**, latest tag `0020_neat_agent_brand`, idx 20.
- `packages/database/drizzle/*.sql`: **21 files**; `0021*` **ABSENT**; no `0021` snapshot in `meta/`.
- `db:check` and `db:generate` both exit 0 after all P1 changes — generate produced no new migration (verified post-gate). `MIGRATION 0021 REQUIRED: NO` upheld.

## §12 Permission State

- **29 permissions / 55 role mappings (student 11 / teacher 18 / admin 26)** — enforced live by sentinels `rbac.db.test.ts:64,79,89,101,111` and `audit-migration.db.test.ts` (post-0020 expectations), all green inside this run's 314/314 DATABASE suite.
- `PERMISSION DELTA: +0` · `ROLE-MAPPING DELTA: +0`. No seed, schema, or permission file was touched.

## §13 Dependency State

- **No `pnpm add` / `pnpm install` executed in P1.** Package manifests and `pnpm-lock.yaml` were not modified by this phase (the pre-existing `M` flags on `apps/web/package.json`, `packages/database/package.json`, `pnpm-lock.yaml` pre-date P1 — see §14).
- Counts: api 7 dependencies / 5 dev, web 9 / 12, shared + database unchanged, root 0 / 4 → **DELTA: +0 production / +0 development** (matches plan §61 projection).
- `zod` (already an api dependency) provided all validation; `@fastify/cors@11.3.0` used as-is. Audit numbers (0 critical / 10 high / 5 moderate) unchanged from plan §58; upgrades remain post-V1 scope.

## §14 File Inventory (plan §72–§73 audit)

**P1's own delta — exactly 6 files:**

| Class | File |
|---|---|
| NEW (2) | `apps/api/src/config/env.ts`, `apps/api/src/config/env.test.ts` |
| MODIFIED (4) | `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/api-client.test.ts` |
| DELETED (0) | — |

**Git state:** plan-time 318 status entries → **322 after P1 code** (137 `M` + 1 `D` + 184 `??`) → **323 including this report** (137 `M` + 1 `D` + 185 `??`). The delta from 318 is exactly +4 tracked modifications (the four named files) and +1 new untracked path (`apps/api/src/config/`, two files). **Pre-existing dirty surface: 133 `M` + 1 `D` (`apps/web/src/features/home/HomePage.tsx`) + 183 `??` = 317 entries** — all originating from earlier feature rounds committed never since `2f856c3`, none touched by this session. No file outside the six was created, edited, or deleted by P1.

## §15 Out-of-Scope Proof (plan §64 P1 hard stops — nothing beyond them)

| Forbidden in P1 | Evidence |
|---|---|
| New dependencies | No install command run; manifests untouched by P1 (§13) |
| Migration / journal edits | Journal 21 entries, 0021 absent, verified after all gates (§11) |
| Security headers | Not present; no header hook added (P2 scope) |
| Rate limiting | None (deferred per plan §56) |
| Graceful-shutdown changes | `server.ts` SIGINT/SIGTERM block and `app.ts` `onClose` hook unchanged (diff confined to config resolution/listen values/comment) |
| Readiness route / health changes | No route registrations added or altered; `health.test.ts` untouched and green |
| Logger redaction / logger-options extraction | Not present (P2; P1 only wires `level` from config) |
| CI / `.nvmrc` | `.github/` and `.nvmrc` not created (P3) |
| Docs, README, `.env.example`, release checklist | Not created/modified (P4/P5) |
| Build number / version bump | `version:"0.1.0"` unchanged (test green); no version/build files exist |
| Test weakening | 0 existing tests deleted; `api-client.test.ts` 13 original cases intact + 4 appended |
| Root gate serialization | Root `package.json` untouched (P3) |
| Network egress / SDKs / telemetry | None added |

## §16 Deviations and Decisions

| # | Item | Plan ref | Classification | Impact |
|---|---|---|---|---|
| D1 | CORS registered as single-member array instead of fixed string | §39 | Implementation decision **within** the contract (string form physically cannot omit the header for disallowed origins — `@fastify/cors` 11.3.0 source) | Allowed-origin header value unchanged; disallowed now correctly gets no `ACAO`; `Vary: Origin` added |
| D2 | `buildApp(config?: AppConfig)` optional parameter | §65 | Design choice | Validation executes once at startup; tests inject resolved configs without `process.env` mutation; all ~100 existing call sites unchanged |
| D3 | Blank/whitespace optional values treated as unset (port, host, level; CORS origin in dev/test) | silent | Lenient-strictness choice | Zero suite impact; previously a blank `API_HOST` reached `listen()` and failed opaquely |
| D4 | Production checks for `DATABASE_URL`/`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` are presence-only (no format parsing) | §38 "missing" | Per-plan | Format validation remains where it already lives (`parseDatabaseConfig` at first DB use) |
| D5 | `NODE_ENV` unset → development even for `node dist/server.js` | §35 mode selector | Per-plan | Production deployments **must** set `NODE_ENV=production`; to be mandated in P4 `docs/deployment.md` and P5 release checklist |
| D6 | `API_CORS_ORIGIN` validated in all modes when the key is present | §39 "no wildcard in any mode" | Per-plan | Dev/test change only for previously-accepted invalid values; the repo never sets this key outside the new tests |
| D7 | Development/test CORS behavior | §374 zero-diff rule | Proven | Full suites green with **no new env keys**; default origin, port, host, level, and allowed-origin header behavior identical to baseline |

## §17 Blockers

**None.** No missing prerequisite, no failed gate, no environment blocker. One routine TypeScript fix during development (`parseOrThrow` generic widened to `z.ZodTypeAny` for the transforming port schema) — resolved, typecheck green, not a blocker.

## §18 Next Safe Step

`RELEASE HARDENING V1 PHASE 2 — PER APPROVED PLAN` (§66: security-headers hook, logger options + redaction, shutdown module, readiness route, error-disclosure regression lock). P1's validated config surface (`resolveConfig`, `AppConfig`, `logLevel`, `corsOrigin`) is the input contract every later phase consumes.

---

FINAL TEST TOTALS: 3309/3309 PASSING — API 1577/1577 (111 FILES, 498 SUITES), DATABASE 314/314 (23 FILES, 93 SUITES), WEB 1418/1418 (106 FILES, 400 SUITES), TOTAL 3309/3309 (240 FILES, 991 SUITES), 0 FAILURES

READY FOR RELEASE HARDENING V1 PHASE 1 REVIEW
