# PLATFORM ADMIN V1 — IMPLEMENTATION CLOSURE REPORT (PHASE 5 — FINAL INTEGRATED CLOSURE)

**Domain:** PLATFORM ADMIN V1 (platform-global administrator lifecycle + global institution read plane)
**Authoritative contract:** `PLATFORM-ADMIN-PLAN.md` (ROUND-3 RECONCILED — 2026-09-27, 77 sections, final line `READY FOR PLATFORM ADMIN PLAN REVIEW`)
**Predecessor records revalidated:** `POST-AUDIT-LOG-ROADMAP-AUDIT.md` · `AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md` · `PLATFORM_ADMIN_V1_PHASE1_SHARED_CLOSURE_REPORT.md` · `PLATFORM_ADMIN_V1_PHASE2_DATABASE_CLOSURE_REPORT.md` · `PLATFORM_ADMIN_V1_PHASE3_API_CLOSURE_REPORT.md` · `PLATFORM_ADMIN_V1_PHASE4_WEB_CLOSURE_REPORT.md`
**Phase:** P5 of PLATFORM ADMIN V1 — validation, reconciliation and reporting only
**Date:** 2026-09-27
**Source files changed by this phase:** **0** (the only file created is this report)
**Blockers:** **NONE**

---

## 1. EXECUTIVE SUMMARY

Platform Admin V1 is implemented, integrated and verified across all four workspaces.

| Dimension | Result |
|-----------|--------|
| Routes delivered | **5 / 5** API (`/api/v1/platform/*`), **4 / 4** Web (`/platform/*`) |
| Every route preHandler | exactly `[requireIdentity, requirePlatformAdmin]` |
| Bootstrap | library + CLI only — **0** HTTP/web consumers |
| Lifecycle rules | duplicate-grant, regrant-same-row, self-revoke, last-active — all enforced in real PostgreSQL transactions and proven by live races |
| Migration | **unchanged** — journal `21` entries, latest `0020_neat_agent_brand`, `0021` **ABSENT** |
| Permissions | **29** keys, **55** role mappings (11 / 18 / 26) — **unchanged** |
| Dependencies | **+0 added / +0 removed / +0 updated** in the domain window |
| Localization | `platform-admin` **94 EN / 94 AR**, exact parity; navigation **29 / 29** |
| Full regression | **3269 / 3269 PASS** — DB **314**, API **1541**, Web **1414** |
| Gates run this phase | **20 / 20 PASS** (16 workspace gates + 4 focused suites) |
| Files deleted by this domain | **0** |
| Blockers | **NONE** |

**Verdict (final block, §30):** `PLATFORM ADMIN V1: VALIDATED / CLOSED`.

---

## 2. SCOPE OF PHASE 5

Phase 5 is **read-only validation + reconciliation + reporting**.

**Done:** re-read the plan and all six predecessor/phase records; re-ran every workspace gate and four focused suites; re-derived every count from live vitest JSON; re-scanned routes, preHandlers, imports, migration journal, permissions, role mappings, dependency manifests, localization registries, forbidden-pattern scans, file inventory by mtime, and the working tree; wrote this report.

**Not done, deliberately:** no feature work, no schema or migration change, no permission or role-mapping change, no dependency install, no source or test edit, no test skipped/retried/deleted, no README/CI/CORS/deployment/observability work (maintenance, per plan §48/§76), no start of the next domain, no roadmap audit.

---

## 3. BASELINE RECONCILIATION — LIVE IS AUTHORITY

### 3.1 The prompt's baseline snapshot is stale and is superseded

The Phase 5 prompt quotes a pre-Platform-Admin baseline of **DB 304 / API 1453 / WEB 1368 / TOTAL 3125 / 230 test files**.

That snapshot is **stale and formally superseded** — it was frozen from `apps/api/api-test-results.json` at `2026-09-24T13:45:43Z`, before Audit Log V1 Phases 2–3 closed. The Phase 1 closure record (`PLATFORM_ADMIN_V1_PHASE1_SHARED_CLOSURE_REPORT.md` §B) and the plan (`PLATFORM-ADMIN-PLAN.md` §1, round-3) both replaced it with live gate evidence timestamped **2026-09-27T11:39:36Z**.

| Package | Prompt snapshot (stale) | **Live pre-Platform-Admin authority** | Δ |
|---------|------------------------:|--------------------------------------:|---|
| DB tests | 304 (22 files) | **304** (22 files / 91 suites) | 0 |
| API tests | 1453 (104 files) | **1484** (106 files / 477 suites) | +31 |
| Web tests | 1368 (104 files) | **1368** (104 files / 387 suites) | 0 |
| **TOTAL** | **3125 / 230 files** | **3156 / 232 files / 955 suites** | **+31 / +2** |

Identities, both stated for the record:

- **Superseded:** `1453 - 0 = 1453` ⇒ `304 + 1453 + 1368 = 3125`, files `230`.
- **Authoritative:** `1363 + 121 = 1484` ⇒ `304 + 1484 + 1368 = 3156`, files `22 + 106 + 104 = 232`, suites `91 + 477 + 387 = 955`.

**`1453 / 3125 / 230` is never used as a baseline anywhere in this report.**

### 3.2 The "310 test files" arithmetic error is corrected

The prompt's §3 reads *"`22 + 104 + 104 = 310`"*. That arithmetic is wrong; the round-1 plan draft made the same mistake and it was retired in plan §1 (round-2 file-count correction).

- Correct arithmetic against the stale snapshot: `22 + 104 + 104 = **230**`.
- Correct arithmetic against the live authority: `22 + 106 + 104 = **232**`.
- `310` appears nowhere in any gate, any closure record, or this report.

### 3.3 Every projection quoted by the prompt is stale

| Source | Projection | Status |
|--------|-----------|--------|
| Prompt §4 | DB 314 · API 1505 · Web 1408 · **TOTAL 3227** | **superseded** — built on `1453` and on `+52/+40` deltas |
| Plan §40 (frozen) | DB 314 · API 1537 · Web 1414 · **TOTAL 3265 / 238 files** | **superseded as a total** — its API row used the pre-P1 figure `1484`; live API is `1541` |
| **Measured actual** | **DB 314 · API 1541 · Web 1414 · TOTAL 3269 / 239 files** | **used everywhere below** |

Reconciliation of the `3265 → 3269` gap, exactly and with no padding:

```
plan §40  API = 1484 + 53        = 1537   (files 106 + 3 = 109)
actual    API = 1484 + 4  + 53   = 1541   (files 106 + 1 + 3 = 110)
                     ^^^^^
                     P1 added apps/api/src/lib/errors/app-errors.test.ts (4 tests),
                     which §40's pre-P1 baseline could not contain.

plan §40  TOTAL = 3156 + 109 = 3265   files 232 + 6  = 238
actual    TOTAL = 3156 + 113 = 3269   files 232 + 7  = 239
                     DB +10, API +57 (= 4 + 53), WEB +46
```

**No count was padded, trimmed, skipped, retried-in-report, or fabricated to reach any projected figure.** The one deviation from the frozen projection (+4 tests, +1 file) is attributable to a single, already-documented Phase 1 file (P1 deviation N-2).

---

## 4. PHASE RECONCILIATION — P1 THROUGH P5

| Phase | Scope | Tests after | Files after | Suites after | Report |
|-------|-------|------------:|------------:|-------------:|--------|
| Baseline (live) | pre-domain | **3156** | **232** | **955** | — |
| P1 shared contracts + errors | shared schemas, 8 error classes, 1 test file | **3160** (+4) | 233 (+1) | 957 (+2) | `…_PHASE1_SHARED_CLOSURE_REPORT.md` — 11 / 11 gates |
| P2 database bootstrap + lifecycle | seed library + CLI + script + 1 DB test file | **3170** (+10) | 234 (+1) | 959 (+2) | `…_PHASE2_DATABASE_CLOSURE_REPORT.md` — 15 / 15 gates |
| P3 operational API | 5 routes, 2 services, 2 repositories, 3 test files | **3223** (+53) | 237 (+3) | 971 (+12) | `…_PHASE3_API_CLOSURE_REPORT.md` — 16 / 16 gates |
| P4 Web + localization + RTL | 14 Web production files, 2 test files, 2 locales, 6 modified | **3269** (+46) | 239 (+2) | 983 (+12) | `…_PHASE4_WEB_CLOSURE_REPORT.md` — 16 / 16 gates |
| **P5 integrated closure** | **validation + reconciliation + this report** | **3269** (±0) | **239** (±0) | **983** (±0) | **this file** — 20 / 20 gates |

Every phase report's own arithmetic re-verified and internally consistent: `3156 → 3160 → 3170 → 3223 → 3269`, `232 → 233 → 234 → 237 → 239`, `955 → 957 → 959 → 971 → 983`.

---

## 5. FINAL TEST ARITHMETIC — MEASURED, NOT PROJECTED

Counts are read from vitest's JSON reporter (`numTotalTests` / `numTotalTestSuites` / `testResults.length`), evidence written this phase to `%TEMP%\opencode\p5_api.json`, `p5_db.json`, `p5_web.json`.

| Workspace | Before (tests / files / suites) | After (tests / files / suites) | Δ tests | Δ files | Δ suites |
|-----------|--------------------------------:|-------------------------------:|--------:|--------:|---------:|
| `packages/database` | 304 / 22 / 91 | **314 / 23 / 93** | +10 | +1 | +2 |
| `apps/api` | 1484 / 106 / 477 | **1541 / 110 / 491** | +57 | +4 | +14 |
| `apps/web` | 1368 / 104 / 387 | **1414 / 106 / 399** | +46 | +2 | +12 |
| **TOTAL** | **3156 / 232 / 955** | **3269 / 239 / 983** | **+113** | **+7** | **+28** |

Identities verified against the JSON:

```
314 + 1541 + 1414 = 3269
 23 +  110 +  106 = 239
 93 +  491 +  399 = 983
3269 - 3156 = 113   =  10 (DB) + 57 (API) + 46 (Web)
239 - 232 = 7       =   1 (DB) +   4 (API) +  2 (Web)
 983 - 955 = 28     =   2 (DB) +  14 (API) + 12 (Web)
```

**Test-file count arithmetic (corrected):** `22 + 106 + 104 = 232` before, `23 + 110 + 106 = 239` after. The prompt's `310` figure is not used.

`packages/shared` has **no test script and zero test files** (scripts are exactly `build`, `typecheck`, `lint`, `clean`) — documented as P1 deviation N-3 and unchanged. Shared correctness is proven by typecheck + build + runtime parse evidence.

---

## 6. PRODUCT SURFACE DELIVERED

### 6.1 What Platform Admin V1 is

A **global (non-tenant) administration plane**: an operator bootstraps the first platform administrator out-of-band via CLI, and thereafter an active platform administrator can list/grant/revoke platform administrators and read the global institution inventory. Tenant membership, tenant roles and the selected tenant institution are never consulted.

### 6.2 Out of scope — verified absent (plan §5 / §45 / §46)

| Excluded item | Evidence |
|---------------|----------|
| Migration `0021` / any DDL | `packages/database/drizzle/0021*` glob **empty**; journal last tag `0020_neat_agent_brand` |
| New permission keys | `PERMISSION_KEYS` = **29**, zero `platform.*` entries |
| Institution mutations (create/suspend/reactivate) | `platform-institution.service.ts` **0** write calls; module registers only 2 `app.post` (grant, revoke) |
| User directory search / picker for grant | grant body is exactly `{ applicationUserId: uuid }`; `userSearch`/`user-picker` keyword scan **0** hits |
| Impersonation | `impersonat` keyword scan over the module **0** hits |
| Platform-global audit | `appendAuditEvent` / `audit-log.service` / `audit_logs` in the module **0** hits |
| Bulk actions / CSV export | `bulk` keyword scan over platform files **0** hits |
| Keyset pagination | offset/limit envelope only |
| Realtime / polling / SSE | `refetchInterval`, `EventSource`, `new WebSocket`, `useSWR` in the platform-admin feature **0** hits |
| Build number | no build-number file anywhere in the repository |

---

## 7. API ROUTE TABLE AND preHandler PROOF

Source of truth: `apps/api/src/modules/platform-admin/platform-admin.routes.ts`.

```
32: const handlers = [requireIdentity, requirePlatformAdmin] as const;
```

| # | Method | Path | preHandler | Input schema (parsed first) | Success | Response schema (parsed before send) |
|---|--------|------|-----------|------------------------------|---------|--------------------------------------|
| 1 | GET | `/api/v1/platform/administrators` | `[...handlers]` (line 37) | `listPlatformAdministratorsQuerySchema` (line 39) | 200 | `listPlatformAdministratorsResponseSchema` (line 41) |
| 2 | POST | `/api/v1/platform/administrators` | `[...handlers]` (line 48) | `grantPlatformAdministratorRequestSchema` (line 50) | **201** if `created`, else **200** | `grantPlatformAdministratorResponseSchema` (line 52) |
| 3 | POST | `/api/v1/platform/administrators/:platformAdministratorId/revoke` | `[...handlers]` (line 61) | `revokePlatformAdministratorParamsSchema` (line 63) | 200 | `revokePlatformAdministratorResponseSchema` (line 68) |
| 4 | GET | `/api/v1/platform/institutions` | `[...handlers]` (line 75) | `listPlatformInstitutionsQuerySchema` (line 77) | 200 | `listPlatformInstitutionsResponseSchema` (line 79) |
| 5 | GET | `/api/v1/platform/institutions/:institutionId` | `[...handlers]` (line 86) | `platformInstitutionIdParamsSchema` (line 88) | 200 | `platformInstitutionDetailResponseSchema` (line 90) |

- **5 route registrations, no sixth.** `app.get` × 3, `app.post` × 2; **0** `app.put` / `app.patch` / `app.delete`.
- **Input parse = 5 / 5** (lines 39, 50, 63, 77, 88); **response parse = 5 / 5** (lines 41, 52, 68, 79, 90).
- Registration in `apps/api/src/app.ts`: line 37 import, line 210 comment *"(global plane — requireIdentity + requirePlatformAdmin, no tenant context)"*, line 211 `await app.register(platformAdminRoutes);`. `app.register(` count = **36** (1 CORS + 35 route modules).
- Envelope: every handler answers `{ success: true, data: result }`; a Zod failure falls through to the central handler as **400 `VALIDATION_ERROR`**.

### 7.1 What is deliberately absent from the module

The words `requireTenant`, `requirePermission`, `requireAuthorization` and `X-Institution-Id` appear in `platform-admin.routes.ts` **only inside the documentation comment at lines 23–25**, which states they are deliberately not used. The `import` lines of all 8 module files contain exactly:

```
require-identity.js  →  requireIdentity
require-platform-admin.js  →  requirePlatformAdmin
```

No other middleware is imported. No `getInstitutionId`, no membership or role lookup, no `X-Institution-Id` read anywhere in `apps/api/src/modules/platform-admin/**`.

---

## 8. WEB ROUTE TABLE, GUARD AND NAVIGATION

Source of truth: `apps/web/src/app/App.tsx` (4 routes, all siblings of `admin/*`, **none nested under `/admin/*`**):

| # | Path | Guard | Fallback |
|---|------|-------|----------|
| 1 | `/platform` | `<PlatformAdminGuard>` (line 196) | `<AccessDenied />` |
| 2 | `/platform/administrators` | `<PlatformAdminGuard>` (line 204) | `<AccessDenied />` |
| 3 | `/platform/institutions` | `<PlatformAdminGuard>` (line 212) | `<AccessDenied />` |
| 4 | `/platform/institutions/:institutionId` | `<PlatformAdminGuard>` (line 220) | `<AccessDenied />` |

`PlatformAdminGuard` (`apps/web/src/features/platform-authorization/platform-admin-guard.tsx`) reads `usePlatformAuthorization()` internally, renders `fallback` while loading or on error, and never accepts a caller-supplied authority. Its own doc comment states the invariant: *"Frontend guard remains UX only. Every platform API remains protected by backend requirePlatformAdmin. No caller-supplied authority override."*

**Navigation** (`apps/web/src/app/AppShell.tsx` lines 153–161): the Platform Admin group is appended **after** the Admin group and is shown **only** when `!platform.isLoading && !platform.isError && platform.isPlatformAdmin`. The tenant `users.manage` permission plays no part — proven bidirectionally by `AppShell.test.tsx` (platform-admin **without** `users.manage` ⇒ visible; tenant admin **with** `users.manage` ⇒ hidden).

Nav keys: `platformAdmin`, `platformAdministrators`, `platformInstitutions` — present in both `en/navigation.json` and `ar/navigation.json`.

---

## 9. LIFECYCLE MATRIX, TRANSACTIONS AND CONCURRENCY

### 9.1 Grant / regrant — `POST /api/v1/platform/administrators`

| # | Situation | Result |
|---|-----------|--------|
| 1 | target application user absent | **404 `APPLICATION_USER_NOT_FOUND`** (thrown before any admin read) |
| 2 | target `status !== 'active'` | **403 `PLATFORM_ADMIN_TARGET_INACTIVE`** |
| 3 | no administrator row | `INSERT active`, `created: true`, **201** |
| 4 | row exists `revoked` | conditional `UPDATE … WHERE status='revoked'` → same row id, `created: false`, **200** |
| 5 | row exists `active` | **409 `PLATFORM_ADMIN_ALREADY_ACTIVE`** |
| 6 | two concurrent grants | exactly one INSERT wins; the loser's driver `23505` + `platform_administrators_user_id_active_idx` → **409** |
| 7 | two concurrent regrants of one revoked row | exactly one conditional UPDATE matches 1 row; the loser matches 0 rows → **409** |
| 8 | malformed body | **400 `VALIDATION_ERROR`** |

### 9.2 Revoke — `POST /api/v1/platform/administrators/:id/revoke`

Validation order is frozen and asserted by ordering-specific tests: **404 → status → self → last-active → write.**

| # | Situation | Result |
|---|-----------|--------|
| 1 | id unknown / not a uuid | **404 `PLATFORM_ADMIN_NOT_FOUND`** / **400** |
| 2 | target already `revoked` (including the caller's own row) | **409 `PLATFORM_ADMIN_ALREADY_REVOKED`** |
| 3 | `target.userId === callerUserId` | **403 `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN`**, thrown before any count |
| 4 | active count `<= 1` under the locks | **409 `PLATFORM_ADMIN_LAST_ACTIVE`**, thrown before the UPDATE |
| 5 | otherwise | guarded `UPDATE active → revoked`, `revoked_at = now()`, **200** |

### 9.3 Transaction design (both mutations, one `db.transaction`)

Grant: `FOR SHARE` target read → admin row read → 409 / conditional UPDATE / INSERT → response DTO → COMMIT. No lifecycle lock on the grant path; correctness rests on the partial unique index plus the conditional predicate.

Revoke: **first statement** `SELECT id FROM platform_administrators WHERE status='active' ORDER BY id FOR UPDATE` → `FOR UPDATE` on the target → 404 → 409 → 403 → `count(*)` evaluated **under the locks** → 409 if `<= 1` → guarded UPDATE → COMMIT. Ordering by `id` gives every transaction the same global lock order (PostgreSQL `LockRows → Sort`), so concurrent revokes **queue instead of deadlocking**. Any throw propagates out of the callback ⇒ `ROLLBACK`, so no committed transaction can ever leave zero active administrators.

### 9.4 Concurrency proofs — live PostgreSQL, 7 / 7 PASS

`platform-admin.concurrency.integration.test.ts`, every race a single `Promise.all` / `Promise.allSettled` with **no sleep, no sequential ordering, no artificial delay**:

| # | Race | Invariant proven |
|---|------|------------------|
| 1 | parallel grant of one never-granted user | one `created: true`, one 409, one row |
| 2 | parallel revoke of one target | one 200, one 409 `ALREADY_REVOKED`, target `revoked` |
| 3 | **reciprocal last-two revoke** | one winner, one `LAST_ACTIVE`; **final active count = 1, never 0** |
| 4 | concurrent regrant of one revoked row | exactly one `created: false` **with the same id**, one 409, one row |
| 5 | regrant concurrent with revoke | one row; never half-populated (`active ⇒ revoked_at NULL`) |
| 6 | raw duplicate INSERT | driver `23505` + `platform_administrators_user_id_active_idx` → `PlatformAdminAlreadyActiveError` / 409 |
| 7 | grant interleaved with revoke | `Set(user_id).size === rows.length`; no duplicate ever exists |

---

## 10. BOOTSTRAP / OPERATOR RUNBOOK

| Item | State |
|------|-------|
| Library | `packages/database/src/seeds/platform-admin-seed.ts` — **pure library**: `process.env` **0**, `process.exit` **0**, `console.` **0** |
| CLI entry | `packages/database/src/seeds/seed-platform-admin.ts` — the only place `process.env` / `process.exit` / `console.` exist |
| Script | `packages/database/package.json` → `"db:seed:platform-admin": "tsx src/seeds/seed-platform-admin.ts"` (scripts only, **+1 line, +0 deps**) |
| Env var | `PLATFORM_ADMIN_APPLICATION_USER_ID` — consumed **only** by the seed command; **absent from `.env.example`** |
| HTTP/web consumers | **0** — recursive scan of `apps/api/src` + `apps/web/src` for `seed-platform-admin` / `runPlatformAdminSeed` / `PLATFORM_ADMIN_APPLICATION_USER_ID` returns zero files |
| Error codes | exactly 4 — `PLATFORM_ADMIN_SEED_ENV_MISSING` (×2 occurrences: decl + message), `PLATFORM_ADMIN_SEED_INVALID_USER_ID` (×3), `PLATFORM_ADMIN_SEED_TARGET_MISSING` (×2), `PLATFORM_ADMIN_SEED_TARGET_INACTIVE` (×2) |
| Outcomes | `created` / `already-active` / `reactivated` (same row id, `granted_at` advanced, `revoked_at` cleared) |
| Input validation | frozen local UUID regex, **no zod added to `packages/database`**; validated **before** any DB interaction |
| Target rule | must exist **and** be `active` — otherwise no row is written |

Operator sequence (proven end-to-end in P2 §M, 6/6 scenarios against `TEST_DATABASE_URL`, test DB restored to `admins=0 users=0`): set `DATABASE_URL`, set `PLATFORM_ADMIN_APPLICATION_USER_ID` to an existing active user, run `pnpm --filter @education-template/database db:seed:platform-admin`, read the outcome line, repeat safely (idempotent). Failure paths exit `1` **before opening a connection** and never print the UUID or the connection string.

---

## 11. AUTHORIZATION MODEL — GLOBAL PLANE

| Property | Evidence |
|----------|----------|
| Backend authority | `requirePlatformAdmin` re-resolves the administrator row from PostgreSQL on **every** request; status is **never** taken from the JWT |
| Fixed order | `requirePlatformAdmin` throws if `request.auth` is absent, so `[requireIdentity, requirePlatformAdmin]` is enforced at runtime |
| Unauthenticated | **401 `AUTH_MISSING_TOKEN`** (tests 2, 14, 23, 32) |
| Authenticated non-admin | **403 `PLATFORM_ADMIN_REQUIRED`** (tests 3, 15, 24, 31) |
| Revoked administrator | **403 `PLATFORM_ADMIN_REVOKED`** (tests 4, 16, 25) |
| Tenant header ignored | missing `X-Institution-Id` ⇒ identical 200 (test 35); garbage `X-Institution-Id` ⇒ byte-identical 200 (test 36); `requireTenant` spy **0 calls** (test 37) |
| No permission key | zero `platform.*` keys in the 29-key catalog; `requirePermission` never imported |
| Discovery unchanged | `GET /api/v1/me/platform-authorization` returns exactly `{ isPlatformAdmin }` — `Object.keys(data) === ["isPlatformAdmin"]` (test 38) |
| Frontend guard | UX only; backend is authoritative (§8) |

---

## 12. MIGRATION STATE

| Check | Result |
|-------|--------|
| `packages/database/drizzle/meta/_journal.json` | **21 entries**, `idx` 0…20, last tag **`0020_neat_agent_brand`** |
| `.sql` migration files | **21**, latest `0020_neat_agent_brand.sql` |
| `0021*` anywhere under `packages/database` | **0 matches** (directory glob + recursive walk) |
| `pnpm --filter @education-template/database db:check` | **PASS** — `Everything's fine 🐶🔥` |
| `pnpm --filter @education-template/database db:generate` | **PASS** — `No schema changes, nothing to migrate 😴` (zero drift) |
| Schema touched by this domain | **none** — runtime tables are the pre-existing `platform_administrators` + `application_users` only |
| Next available position | **0021** — reserved, not consumed |

**Plan §51 gate "every lifecycle mutation acquires `pg_advisory_xact_lock(...)` first" is satisfied by design deviation, not literally.** No `pg_advisory_xact_lock` / `hashtextextended` exists anywhere in the platform-admin module or in `packages/database` (the only advisory locks in the repository are the pre-existing scheduled-session ones). Revoke instead takes deterministic `FOR UPDATE` row locks as its first transaction statement — documented as **P3 deviation N-1**, with the last-active invariant proven by the live reciprocal race (test 3) rather than argued. The seed takes no lock at all — **P2 deviation N-3** — because a seed can only insert, reactivate or no-op and can never reduce the active count.

---

## 13. PERMISSION STATE

| Check | Result |
|-------|--------|
| `PERMISSION_KEYS` in `packages/shared/src/schemas/permissions.schema.ts` | **29**, unique **29** |
| `SYSTEM_PERMISSIONS` in `packages/database/src/seeds/system-permissions.ts` | **29** entries, header comment `Exact count: 29` |
| Role mappings (`seed-system-data.ts` `ROLE_PERMISSION_MAPPINGS`) | **student 11 / teacher 18 / admin 26 = 55** |
| New `platform.*` key | **none** |
| `requirePermission` in the module | **0** |
| Forbidden audit keys (`audit.create` / `audit.write` / `audit.delete` / `audit.export` / `audit.manage`) anywhere in `apps/` + `packages/` | **0 occurrences** |
| Seed / schema / shared catalog changed by this domain | **none** |

---

## 14. DEPENDENCY STATE

| Manifest | deps / devDeps | Changed inside the Platform Admin window? |
|----------|---------------:|-------------------------------------------|
| root `package.json` | 0 / 4 | **NO** |
| `apps/api/package.json` | 7 / 5 | **NO** |
| `apps/web/package.json` | 9 / 12 | **NO** (its +2 `i18next` / `react-i18next` predates this domain) |
| `packages/shared/package.json` | 1 / 1 | **NO** |
| `packages/database/package.json` | 3 / 6 | **scripts only** — one line, `db:seed:platform-admin`; dependency objects byte-identical |
| `pnpm-lock.yaml` | — | **NO** — mtime older than the Platform Admin window; its +60 lines belong to the earlier localization foundation |
| `.env.example` | — | **NO** — mtime older than the window; still contains no `PLATFORM_ADMIN_APPLICATION_USER_ID` |

**Net dependency delta for Platform Admin V1: +0 added / +0 removed / +0 updated / +0 lockfile lines.** No third-party import was introduced by the module (only `drizzle-orm`, `@education-template/database`, `@education-template/shared` and in-repo modules).

---

## 15. LOCALIZATION STATE

| Check | Result |
|-------|--------|
| `resources/en/platform-admin.json` | **94** keys |
| `resources/ar/platform-admin.json` | **94** keys |
| EN/AR parity for the domain | **exact** (identical sorted key sets) |
| `resources/en/navigation.json` | **29** keys, incl. `platformAdmin`, `platformAdministrators`, `platformInstitutions` |
| `resources/ar/navigation.json` | **29** keys, same three platform keys |
| Whole application | **369 EN / 369 AR** keys across 7 + 7 resource files — **parity exact** |
| Namespace registered in `i18n.ts` | lines 10, 18 (imports), 41 (`en`), 50 (`ar`), 62 (`ns`) |
| Type entry in `resources.d.ts` | line 7 import, line 19 `"platform-admin": typeof platformAdmin` |
| Registered in `test-setup.ts` | lines 11–12 (imports), 22 (`en`), 26 (`ar`), 31 (`ns` array) |
| All three registry files touched | **YES** — plan §47 question 5 required exactly these three |

**Full application localization: NOT COMPLETE — domain copy migration deferred.** (Preserved verbatim from the localization foundation; Platform Admin V1 ships only the platform-administration domain.)

---

## 16. RTL, ACCESSIBILITY AND RESPONSIVE

### 16.1 RTL

Direction comes from the localization foundation's CSS (`dir` driven by i18next language), not from per-component styling. Platform Admin production files contain **0** `document.dir` writes and **0** inline `style={{ direction: … }}`. Test-only `dir` handling lives in the test harness (plan §26 permits it).

### 16.2 Accessibility (measured across the 14 production files)

| Requirement (plan §27) | Measured |
|------------------------|----------|
| Page heading — single localized `h1` | **4** `<h1>` (one per page component) |
| Semantic table + `th scope` | **12** `scope=` attributes on `<th>` |
| Filters — `aria-label` on controls | **9** `aria-*` attributes, **3** `htmlFor`, **3** `<label` |
| Status — text + badge, never colour-only | status rendered as localized text in every list |
| Dialogs — `role="dialog"`, `aria-modal`, `aria-labelledby` | **2** `role="dialog"`, **2** `aria-modal`, **2** `aria-labelledby` |
| Errors — `role="alert"` | **5** |
| Loading/empty — `role="status"` | **4** |
| Actions — real `button` elements | **17** `<button>`, **0** div-only click targets for primary actions |
| Keyboard — dialogs close on Escape | **2** `Escape` handlers + **6** `onKeyDown` |

### 16.3 Responsive (plan §28)

- Both wide tables are wrapped in `overflow-x-auto` — **2** occurrences, one per list page: no page-level horizontal overflow.
- Layout uses `grid` / `grid-cols-2` / `flex` / `flex-wrap`, i.e. fluid containers rather than fixed pixel widths.
- No fixed-width layout that breaks at 360 px.

---

## 17. QUERY-KEY ISOLATION AND CACHE INVALIDATION

Factory: `apps/web/src/features/platform-admin/platform-admin-keys.ts`.

```
all             = ["platform-admin"]
scope(userId)   = ["platform-admin", applicationUserId]
administrators  = [...scope(userId), "administrators", filters]
institutions    = [...scope(userId), "institutions",   filters]
institutionDetail(userId, institutionId)
                = [...scope(userId), "institution", institutionId]
```

| Property | Evidence |
|----------|----------|
| Identity dimension mandatory | every list/detail key embeds the given `applicationUserId` at index 1 (keys test 5) |
| **Zero tenant dimensions** | keys test 4 serializes every builder and asserts the result contains **no** `institutionMembershipId`, **no** `membershipId`, **no** `institutionId` field name, **no** `X-Institution-Id`, **no** `tenant` |
| Tenant switch is irrelevant | keys test 7 — identical keys before/after two `persistSelectedInstitution` calls |
| Identity switch is relevant | keys test 8 — different `applicationUserId` ⇒ different keys |
| Distinct family from discovery | `platformAdminKeys.all = ["platform-admin"]` vs `platformAuthorizationKeys.all = ["platform-authorization"]` (keys test 6) |
| Mutation invalidation is caller-scoped | both `use-grant-…` and `use-revoke-…` invalidate `[...platformAdminKeys.scope(applicationUserId), …]` only; `platformAuthorizationKeys` is **deliberately never invalidated** (no V1 endpoint can flip the caller's own discovery boolean) |
| API client is the global one | every hook imports `apiClient` from `@/lib/api-client` — **no tenant wrapper** |

**Note on plan §56 row 14 (honest):** the row asks for a raw grep of `institutionMembershipId|institutionId` over `platform-admin.keys.*` to return zero. A literal grep returns matches — they are (a) the doc comment that forbids those fields and (b) the *parameter name* of `institutionDetail`, plus the test file's own negative assertions. The **effective** property — that no tenant field name or value ever enters a key — is what keys test 4 asserts, and it passes. The raw grep is not a valid oracle here; the semantic assertion is.

---

## 18. INSTITUTION READ CONTRACT

| Aspect | Frozen decision | Implementation |
|--------|-----------------|----------------|
| Surface | 2 read routes | `GET /api/v1/platform/institutions`, `GET /api/v1/platform/institutions/:institutionId` |
| Visible statuses | `active`, `suspended`, `archived` — **all** | `status` is an optional *filter* only: `.where(status ? eq(institutions.status, status) : undefined)`; no status predicate when omitted |
| Membership scoping | none | no membership/role query in `platform-institution.repository.ts` |
| Ordering | `created_at DESC, id DESC` | `.orderBy(desc(institutions.created_at), desc(institutions.id))` |
| Selection | exact frozen field set | `id, name, slug, status, default_language → defaultLanguage, timezone, created_at, updated_at` — **8 fields, nothing else** |
| Mutations | none | `platform-institution.service.ts` write calls = **0** |
| Unknown id | 404 `INSTITUTION_NOT_FOUND` | asserted by HTTP test 34 and service test 8 |
| Pagination | shared envelope | `hasMore = offset + items.length < total` (services lines 70 / 54) |
| `me-institutions` reuse | forbidden | separate repository + service; `me-institutions` untouched |

---

## 19. SECURITY MATRIX (PLAN §42) — EVIDENCE

| # | Threat / control | Status | Evidence |
|---|------------------|--------|----------|
| 1 | Non-admin calls platform API | **BLOCKED** | `requirePlatformAdmin` fresh DB check; 403 tests 3/15/24/31 |
| 2 | Revoked admin with stale JWT | **BLOCKED** | status never read from JWT; row re-resolved per request; 403 tests 4/16/25 |
| 3 | Tenant admin escalates to platform | **BLOCKED** | separate `platform_administrators` table; tenant roles ignored; `requirePermission` never imported; 0 `platform.*` keys |
| 4 | Unauthenticated bootstrap | **BLOCKED** | 0 HTTP/web consumers of the seed; env validation precedes any connection |
| 5 | Self-revoke lockout | **BLOCKED** | 403 `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN` thrown before any count (service test 3 asserts `revokeAdministrator` and `countActive` never called) |
| 6 | Last-admin lockout | **BLOCKED** | count evaluated under the locks; 409 `PLATFORM_ADMIN_LAST_ACTIVE` (service test 4 asserts lock-before-count ordering) |
| 7 | Reciprocal last-two revoke race ⇒ zero admins | **BLOCKED** | `ORDER BY id FOR UPDATE` as first statement; concurrency test 3 proves final active = 1 |
| 8 | Double regrant both succeeding | **BLOCKED** | conditional `UPDATE … WHERE status='revoked'`; concurrency test 4 proves one transition |
| 9 | Grant to a suspended user via race | **BLOCKED** | `FOR SHARE` read + status validation inside the grant TX (plan §17.5) |
| 10 | `X-Institution-Id` confusion | **BLOCKED** | route never reads the tenant header; tests 35–37 |
| 11 | **XSS** in admin/institution display | **CLEAR** | `dangerouslySetInnerHTML` occurrences in the whole of `apps/web/src` = **0**; platform-admin feature = **0**; all interpolated values are React text nodes |
| 12 | **SQL injection** | **CLEAR** | raw SQL strings / `sql\`` / string-concatenated where-clauses in the module = **0**; every statement is a typed Drizzle builder |
| 13 | **IDOR** on revoke/grant | **BLOCKED** | target id Zod-validated as UUID; only active platform administrators reach the handler; no tenant resource is addressable |
| 14 | **CSRF** | **N/A by construction** | authentication is `Authorization: Bearer <token>` injected per request by `api-client.ts` line 75 from `getAccessToken()`; **no cookie auth, no `credentials` mode, zero `cookie`/`csrf` references in `apps/api/src`** |
| 15 | **Input validation** | **PRESENT** | input Zod parse on **5/5** routes → 400 `VALIDATION_ERROR`; response Zod parse on **5/5** → `.strict()` rejects unexpected fields |
| 16 | **Error handling / information disclosure** | **SAFE** | 10 frozen platform codes, all human-readable, no stack/connection-string/UUID leakage; seed CLI prints `<code>: <message>` only |
| 17 | **Secrets / logging hygiene** | **CLEAR** | `console.*` in the module = **0**; `process.env` in module **production files** = **0** (the 4 occurrences are in the HTTP test file); no `.env` edit |
| 18 | **Cache poisoning across users** | **BLOCKED** | keys identity-scoped (§17), tests 5 and 8 |
| 19 | **Type safety** | **CLEAR** | `as any` / `: any` / `@ts-ignore` / `@ts-nocheck` in the API module = **0**; in the Web feature = **0** |
| 20 | **Authorization regression** | **GREEN** | all 5 foundation suites unchanged and passing: `platform-admin-context` 8, `platform-admin.http` 6, `platform-admin.live-db` 10, `map-pg-error` 6, `me-platform-authorization.http` 13 |
| 21 | **Dependency vulnerabilities introduced** | **NONE** | +0/+0/+0 (§14) |
| 22 | **Rate limiting / security headers** | **NOT INTRODUCED, NOT PRE-EXISTING** | repository-wide scan finds **0** `rate-limit`, `rateLimit`, `helmet`, `csrf`, `cookie` references in `apps/api/src`. Adding them is release-hardening work outside this domain (plan §48/§75) and is recorded as maintenance, not as a Platform Admin gap. |
| 23 | **Transport** | per repository convention | the API is served behind the same origin/TLS posture as every other module; no domain-specific change |

---

## 20. PREDECESSOR BOUNDARIES PRESERVED

| Boundary | State |
|----------|-------|
| Audit Log V1 | **unchanged** — 0 `appendAuditEvent` / `audit-log.service` / `audit_logs` references in the platform module; `packages/database/src/schema/audit-logs.ts` untouched; `audit.read` unchanged |
| Grades / Dashboard / Notifications / Announcements / Reports | **untouched** by this domain (no file outside the §22 inventory was written) |
| Migration `0020_neat_agent_brand` | still the latest; journal byte-identical in the window |
| `POST-AUDIT-LOG-ROADMAP-AUDIT.md` | frozen, not edited by any Platform Admin phase |
| `AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | frozen, not edited |
| Tenant RBAC (`29` keys / `55` mappings) | frozen, not edited |
| `requirePlatformAdmin` foundation (plan §3.2) | behaviour unchanged; only consumed |

---

## 21. FILE INVENTORY — NEW / MODIFIED / DELETED

Method: repository-wide mtime scan anchored at `PLATFORM-ADMIN-PLAN.md` (`2026-09-27T12:35:52.445Z`), excluding `node_modules/`, `.git/`, `dist/`, `pgdata/`, `coverage/`, `.turbo/`, `.vite/`, `*.log`; corroborated by `git status --porcelain` and by each phase report's own anchor scan. **51 files** in the window: 47 code/test files + 4 markdown records.

### 21.1 NEW — 31 code/test files (plan §33 froze 30; +1 is P1 deviation N-2)

| Area | Count | Files |
|------|------:|-------|
| Shared production | 1 | `packages/shared/src/schemas/platform-admin.schema.ts` (169 lines) |
| Database production | 2 | `packages/database/src/seeds/platform-admin-seed.ts` (190) · `…/seed-platform-admin.ts` (64) |
| Database test | 1 | `packages/database/tests/platform-admin-lifecycle.db.test.ts` (271) |
| API production | 5 | `platform-admin.routes.ts` · `platform-admin.service.ts` · `platform-admin.repository.ts` · `platform-institution.service.ts` · `platform-institution.repository.ts` |
| API test | 4 | `platform-admin.routes.http.integration.test.ts` · `platform-admin.service.test.ts` · `platform-admin.concurrency.integration.test.ts` · **`apps/api/src/lib/errors/app-errors.test.ts`** (P1 N-2) |
| Web production | 14 | `PlatformAdminOverviewPage.tsx` · `PlatformAdministratorsPage.tsx` · `PlatformInstitutionsPage.tsx` · `PlatformInstitutionDetailPage.tsx` · `GrantAdministratorDialog.tsx` · `RevokeAdministratorDialog.tsx` · `platform-admin-keys.ts` · `platform-admin-errors.ts` · `use-platform-administrators.ts` · `use-grant-platform-administrator.ts` · `use-revoke-platform-administrator.ts` · `use-platform-institutions.ts` · `use-platform-institution.ts` · `index.ts` |
| Web test | 2 | `platform-admin.test.tsx` · `platform-admin-keys.test.ts` |
| Localization | 2 | `resources/en/platform-admin.json` · `resources/ar/platform-admin.json` |
| **Total NEW** | **31** | |

All 24 files under `apps/web/src/features/platform-admin/` and `apps/api/src/modules/platform-admin/` are **LF-only** (CRLF count = 0).

### 21.2 MODIFIED — 15 files (plan §34 froze 14; +1 is P4 deviation N-1)

| Area | Count | Files and change |
|------|------:|------------------|
| Shared production | 1 | `packages/shared/src/index.ts` — +1 line, `export * from "./schemas/platform-admin.schema.js"` |
| Database production | 1 | `packages/database/package.json` — **scripts only**, +1 line |
| API production | 3 | `apps/api/src/app.ts` (+5 registration lines) · `apps/api/src/lib/errors/app-errors.ts` (+84 lines, append-only) · `apps/api/src/lib/errors/map-pg-error.ts` (+10 lines, one narrow branch) |
| API test | **0** | none — plan §34.4 resolved to "no route-registration test exists ⇒ none modified" |
| Web production | 6 | `app/App.tsx` (4 routes) · `app/AppShell.tsx` (nav group) · `resources/en/navigation.json` (+3 keys) · `resources/ar/navigation.json` (+3 keys) · `localization/i18n.ts` (namespace) · `localization/resources.d.ts` (type entry) |
| Web test | 4 | `app/App.routing.test.tsx` (+4 its) · `app/AppShell.test.tsx` (+4 its) · `test-setup.ts` (resource registration) · **`features/dashboard/__tests__/DashboardPage.test.tsx`** (P4 N-1 — `/me/platform-authorization` mock branch) |
| **Total MODIFIED** | **15** | |

### 21.3 DELETED / FACADE — 0

`git status --porcelain` reports exactly **one** deleted file repository-wide: `apps/web/src/features/home/HomePage.tsx`. It is **pre-existing working-tree dirt unrelated to Platform Admin** — it appears in none of the four phase mtime scans, concerns the retired home page, and predates the Platform Admin window. **Platform Admin V1 deleted 0 files, converted 0 files to facades, replaced 0 implementations.**

### 21.4 Markdown records (5)

`PLATFORM-ADMIN-PLAN.md` · `PLATFORM_ADMIN_V1_PHASE1_SHARED_CLOSURE_REPORT.md` · `PLATFORM_ADMIN_V1_PHASE2_DATABASE_CLOSURE_REPORT.md` · `PLATFORM_ADMIN_V1_PHASE3_API_CLOSURE_REPORT.md` · `PLATFORM_ADMIN_V1_PHASE4_WEB_CLOSURE_REPORT.md` — plus this report (created by Phase 5).

### 21.5 Production file size gate (plan §36 — every new production file < 300 lines)

| File | Lines |
|------|------:|
| `platform-admin.repository.ts` | **290** (Phase-3 record reported 291 under its split-length convention) |
| `platform-admin.service.ts` | **173** (recorded 174) |
| `platform-admin.routes.ts` | **94** (recorded 95) |
| `platform-institution.repository.ts` | **86** (recorded 87) |
| `platform-institution.service.ts` | **64** (recorded 65) |
| `PlatformAdministratorsPage.tsx` | **286** — the largest Web production file, under the 300-line gate (Phase-4 deviation N-4) |
| `PlatformInstitutionsPage.tsx` | 222 |
| `platform-admin.schema.ts` | 169 |
| `platform-admin-seed.ts` | 190 |

(Lines exclude the trailing newline. Test files are exempt per plan §36.) Every new production file passes the `< 300` gate. No module barrel `index.ts` exists in `apps/api/src/modules/**` — consistent with all 286 existing module files.

---

## 22. WORKING-TREE CLASSIFICATION

`git status --porcelain` reports **315** entries: **134 modified**, **1 deleted**, **180 untracked**. They are classified, not claimed:

| Class | Examples | Attribution |
|-------|----------|-------------|
| **Platform Admin V1** | `?? apps/api/src/modules/platform-admin/`, `?? apps/web/src/features/platform-admin/`, `?? platform-admin.schema.ts`, `?? platform-admin-seed.ts`, `?? platform-admin-lifecycle.db.test.ts`, `M packages/database/package.json` (+1 script line) | this domain |
| **Pre-existing unrelated, untouched** | `M pnpm-lock.yaml` (+60), `M apps/web/package.json` (+2, i18next), `M .env.example`, `M packages/database/drizzle/meta/_journal.json` (+70, migration 0020), `M` on ~90 academic/invitation/room/scheduled-session files, `??` announcements/assessments/assignments/attendance/audit-logs/content/grades/notifications/reports modules, `D HomePage.tsx` | all have mtimes **older** than the Platform Admin window; zero of them were written by P1–P5 |
| **Repository noise / scratch** | `?? ".timeout 20000"`, `?? test-output.txt`, `M test-output.txt`, `?? ephemeral_0014/`, `?? hash_reconcile.mjs`, `?? run-tests.ps1`, `?? pgdata/`, `?? _journal_backup*.json` | pre-existing; outside every frozen inventory |
| **Planning / closure records** | all `*-PLAN.md`, `POST-*-ROADMAP-AUDIT.md`, `*_CLOSURE_REPORT.md` | documents, not code |

**Dependency-implication check:** no `package.json` other than `packages/database/package.json` (scripts only) and no `pnpm-lock.yaml` line falls inside the Platform Admin window — so the "+0/+0" claim in §14 is proven by mtime, not merely by intent.

---

## 23. TEST INVENTORY

### 23.1 All tests added by Platform Admin V1 — 113

| Phase | File | Tests |
|-------|------|------:|
| P1 | `apps/api/src/lib/errors/app-errors.test.ts` | 4 |
| P2 | `packages/database/tests/platform-admin-lifecycle.db.test.ts` | 10 |
| P3 | `apps/api/src/modules/platform-admin/platform-admin.routes.http.integration.test.ts` | 38 |
| P3 | `apps/api/src/modules/platform-admin/platform-admin.service.test.ts` | 8 |
| P3 | `apps/api/src/modules/platform-admin/platform-admin.concurrency.integration.test.ts` | 7 |
| P4 | `apps/web/src/features/platform-admin/platform-admin.test.tsx` | 30 |
| P4 | `apps/web/src/features/platform-admin/platform-admin-keys.test.ts` | 8 |
| P4 | `apps/web/src/app/App.routing.test.tsx` | **+4** (file now 32) |
| P4 | `apps/web/src/app/AppShell.test.tsx` | **+4** (file now 17) |
| | **Total** | **113** |

`4 + 10 + 38 + 8 + 7 + 30 + 8 + 4 + 4 = 113` = `3269 − 3156` ✓. Nothing else changed.

### 23.2 Foundation suites re-run unchanged (all green)

| File | Tests |
|------|------:|
| `apps/api/src/authorization/platform-admin-context.test.ts` | 8 |
| `apps/api/src/authorization/platform-admin.http.integration.test.ts` | 6 |
| `apps/api/src/authorization/platform-admin.live-db.integration.test.ts` | 10 |
| `apps/api/src/lib/errors/map-pg-error.test.ts` | 6 |
| `apps/api/src/modules/me/me-platform-authorization.http.integration.test.ts` | 13 |
| `apps/web/src/features/platform-authorization/platform-admin-guard.test.tsx` | 4 |
| `apps/web/src/features/platform-authorization/platform-authorization-keys.test.ts` | 4 |
| `apps/web/src/features/platform-authorization/use-platform-authorization.test.tsx` | 12 |
| `packages/database/tests/platform-admin.db.test.ts` | 6 |
| `packages/database/tests/seed.db.test.ts` | 10 |

### 23.3 Domain-family focused inventories (measured this phase)

- **API family, 8 files → 96 / 96 PASS** (context 8 + http 6 + live-db 10 + map-pg-error 6 + me-discovery 13 + concurrency 7 + routes 38 + service 8), plus `app-errors.test.ts` **4 / 4** ⇒ **100 / 100**.
- **Database family, 3 files → 26 / 26 PASS** (lifecycle 10 + platform-admin schema 6 + seed 10).
- **Web family, 8 files → 112 / 112 PASS** (`platform-admin` feature **38** = 30 + 8; `src/app` **54** = 32 + 5 + 17; `platform-authorization` **20** = 4 + 4 + 12).

---

## 24. GATE RESULTS — 20 / 20 PASS

Executed in the frozen order **shared → API → DB → Web**; API and DB full suites were never run concurrently against the same `TEST_DATABASE_URL`.

| # | Workspace | Command | Result |
|---|-----------|---------|--------|
| 1 | shared | `pnpm --filter @education-template/shared typecheck` | **PASS** |
| 2 | shared | `pnpm --filter @education-template/shared lint` | **PASS** |
| 3 | shared | `pnpm --filter @education-template/shared build` | **PASS** |
| 4 | api | `pnpm --filter @education-template/api typecheck` | **PASS** |
| 5 | api | `pnpm --filter @education-template/api lint` | **PASS** |
| 6 | api | `pnpm --filter @education-template/api build` | **PASS** |
| 7 | api | `pnpm --filter @education-template/api run test -- --reporter=json` | **PASS — 1541 / 1541, 110 files, 491 suites** |
| 8 | database | `pnpm --filter @education-template/database typecheck` | **PASS** |
| 9 | database | `pnpm --filter @education-template/database lint` | **PASS** |
| 10 | database | `pnpm --filter @education-template/database db:check` | **PASS — `Everything's fine 🐶🔥`** |
| 11 | database | `pnpm --filter @education-template/database db:generate` | **PASS — `No schema changes, nothing to migrate 😴`** |
| 12 | database | `pnpm --filter @education-template/database run db:test -- --reporter=json` | **PASS — 314 / 314, 23 files, 93 suites** |
| 13 | web | `pnpm --filter @education-template/web typecheck` | **PASS** |
| 14 | web | `pnpm --filter @education-template/web lint` | **PASS** |
| 15 | web | `pnpm --filter @education-template/web build` | **PASS** |
| 16 | web | `pnpm --filter @education-template/web run test -- --reporter=json` | **PASS — 1414 / 1414, 106 files, 399 suites** |
| 17 | focused | API platform family (8 files) | **PASS — 96 / 96** |
| 18 | focused | API error foundation (`app-errors.test.ts`) | **PASS — 4 / 4** |
| 19 | focused | DB platform family (3 files) | **PASS — 26 / 26** |
| 20 | focused | Web platform family + `src/app` + `platform-authorization` (8 files) | **PASS — 112 / 112** |

**Exit code 0 and `success: true` for every one of the three full suites.** Evidence: `%TEMP%\opencode\p5_api.json`, `p5_db.json`, `p5_web.json`, `p5_api_focus.json`, `p5_api_err.json`, `p5_db_focus.json`, `p5_web_focus.json`.

### 24.1 Static verification commands (plan §56 rows 1, 2, 3, 13, 14, 15)

| Row | Check | Result |
|-----|-------|--------|
| 1 | glob `packages/database/drizzle/0021*` | **0 matches** |
| 2 | `_journal.json` last entry | **`0020_neat_agent_brand`** |
| 3 | count `PERMISSION_KEYS` | **29** |
| 13 | audit-logging calls under `platform-admin` | **0 matches** |
| 14 | tenant field names in platform-admin keys | **0 effective occurrences** — asserted semantically by keys test 4; see the honest note in §17 |
| 15 | `dangerouslySetInnerHTML` in the feature folder | **0 matches** |

---

## 25. DATABASE INVARIANTS (RE-VERIFIED)

| Invariant | Value |
|-----------|-------|
| Migration journal entries | **21** (`idx` 0…20) |
| Latest migration | **`0020_neat_agent_brand`** |
| `0021*` | **ABSENT** |
| `platform_administrators` table | pre-existing, untouched: 7 columns, `status` CHECK (`active`/`revoked`), unique `user_id` index `platform_administrators_user_id_active_idx`, `user_id` FK **ON DELETE RESTRICT**, `user_id` NOT NULL |
| `application_users` | untouched |
| `audit_logs` schema | exists, unchanged, never written by this domain |
| Permission count | **29** |
| Role mapping count | **55** (student 11 / teacher 18 / admin 26) |
| Schema drift | **none** (`db:check` clean, `db:generate` = no changes) |
| Full DB suite | **314 / 314** including the seed-count regression suites |

---

## 26. HONEST COVERAGE / KNOWN GAPS

**Proven by committed, passing tests:** all 5 API routes with their status codes, error codes, Zod input/output parsing and envelope; every branch of grant/revoke *including validation ordering*; seven real-PostgreSQL races; the bootstrap contract end to end plus both schema constraints; global-plane authorization with tenant-header neutrality; the 4 Web routes, their guard behaviour in both directions, nav visibility, identity-scoped query keys, EN/AR parity, dialogs/tables a11y, and the responsive table wrappers.

**Not proven, with reasons (accepted, not oversights):**

1. **HTTP-level integration tests mock the service layer** (P3 deviation N-2). All 26 pre-existing `*.http.integration.test.ts` suites in this repository do the same; the real-PostgreSQL behaviour of every branch is covered by the 8 service tests and the 7 concurrency tests.
2. **No single test drives `app.inject` and a real transaction simultaneously.** Accepted for V1; revisit only if a routing→service wiring bug is ever found.
3. **Shared schemas have no committed parse tests** (`packages/shared` has no test runner). Proven by typecheck + build + runtime parse evidence against `dist/` (P1 §E) and end-to-end by the HTTP response-schema assertions (P3).
4. **Two-party races only — no load or soak testing.** Exactly what plan §38.3 specifies.
5. **Seed concurrency is argued, not load-tested.** Guaranteed structurally by the unique `user_id` index plus the `FOR SHARE` read (P2 §Q).
6. **No audit instrumentation for platform operations.** Correct — plan §18 Decision A; must be a separately scoped change.
7. **Full-application localization is incomplete by design** (§15).
8. **Historical flake:** `apps/api/src/modules/content/content.concurrency.integration.test.ts` case **C4** failed in 2 of 6 full API runs during P1 (live-PostgreSQL timing race, Phase-1 vintage, zero content files touched by any Platform Admin phase). Isolated re-run 12/12. **In this Phase 5 run the file is `status=passed`, 12 tests, 0 failed.** No test was skipped or retried in any reported gate.

---

## 27. DEVIATIONS (CARRIED FORWARD — ALL DOCUMENTED AT THEIR ORIGINATING PHASE)

| ID | Phase | Deviation | Disposition |
|----|-------|-----------|-------------|
| N-1…N-8 | P1 | barrel-vs-module export, extra `app-errors.test.ts`, no committed shared tests, `institutionDefaultLanguageSchema`, `accountStatusSchema` reuse, `total` in list responses, `.strict()` everywhere, live baseline authority | accepted, all documented in P1 §N |
| N-1…N-7 | P2 | 3 NEW DB files vs prompt's 2, plan's 10 tests, **no advisory lock in the seed**, active-status required, SQLSTATE 23001 assertion, CLI env validation order, `administratorId` in the result | accepted, P2 §P |
| N-1…N-7 | P3 | **deterministic row locks instead of the advisory lock**, HTTP tests mock services, no module barrel, 291-line repository, concurrency precondition helper, plan §38 arithmetic superseded, institution repository takes no executor | accepted, P3 §S |
| N-1…N-8 | P4 | extra `DashboardPage.test.tsx`, stale prompt 1408 vs plan 1414, stale §40 total 3265 vs live 3269, 304→286 size gate, no standalone `errors` describe, routing/nav coverage form, assertion wording | accepted, P4 §W |
| **D-1** | **P5** | Plan §51's literal gate *"`pg_advisory_xact_lock(...)` on every lifecycle mutation" is **not** satisfied literally | Row locks (`FOR UPDATE … ORDER BY id`) replace the advisory lock with an equal-or-stronger guarantee, proven by live races; P3 N-1, P2 N-3 |
| **D-2** | **P5** | Plan §56 row 14's *raw grep* oracle returns matches on `platform-admin.keys.*` | The matches are a prohibition comment, a parameter name and the test's own negative assertions; the semantic property (no tenant field in any key) is asserted by keys test 4 and passes. §17 |
| **D-3** | **P5** | Actual totals exceed plan §40 (`3269/239` vs `3265/238`) | Attributable entirely to P1's `app-errors.test.ts` (4 tests, 1 file), which §40's pre-P1 API baseline could not contain. §3.3 |
| **D-4** | **P5** | Prompt §3's `22 + 104 + 104 = 310` is arithmetically wrong; prompt §4's `3227` and prompt baseline `3125/230` are stale | Corrected to `230` (snapshot) / `232` (live) and to measured `3269/239`. §3.1–§3.3 |
| **D-5** | **P5** | Plan §56 row 4b artifact `apps/api/api-test-results.json` (1453, mtime 2026-09-24) is stale | Informational provenance only, never a gate. §3.1 |
| **D-6** | **P5** | Repository-wide scan finds **no** rate limiting, helmet, CSRF or cookie handling anywhere in `apps/api/src` | Pre-existing repository posture, not introduced and not removed by this domain; recorded as release-hardening maintenance (plan §48/§75), not as a Platform Admin gap. §19 row 22 |

**Zero open questions. Zero unreviewed blockers.**

---

## 28. BLOCKERS

**NONE.**

No failing test, no flaky test in this phase, no unresolved TODO, no missing environment variable, no schema drift, no dependency change, no reviewer question pending, no gate exit code other than 0.

---

## 29. ACCEPTANCE CHECKLIST — PLAN §51 + PROMPT REQUIRED CONTENT

**Routes and authorization**
- [x] All 5 §13 routes live, each with exactly `[requireIdentity, requirePlatformAdmin]`
- [x] No route under `/api/v1/platform` uses `requireTenant` / `requirePermission` / `requireAuthorization` (import scan = 0; doc-comment-only mentions)
- [x] `X-Institution-Id` ignored — identical 200 with/without it; `requireTenant` spy = 0 calls
- [x] Discovery endpoint unchanged — exactly `{ isPlatformAdmin }`

**Bootstrap**
- [x] Bootstrap only via seed/CLI; **0** HTTP/web consumers; env validation precedes any connection
- [x] Seed target-active rule enforced; 4 frozen error codes; 3 outcomes; library free of `process.env`/`process.exit`/`console`
- [x] `db:seed:platform-admin` script added (scripts only, +1 line, +0 deps); `.env.example` untouched

**Lifecycle**
- [x] Grant: 404 / 403 / 201 `created:true` / 200 `created:false` same id / 409 / 400 all proven
- [x] Revoke: 400 / 404 / 409 already-revoked / 403 self / 409 last-active / 200 all proven
- [x] Validation order 404 → status → self → last-active → write, asserted by ordering-specific tests
- [x] Reciprocal two-admin revoke race proves final active = 1 (never 0)
- [x] Concurrent regrant proves exactly one revoked→active transition + 409 for the loser
- [x] Grant reads `application_users` `FOR SHARE` inside its transaction
- [x] Regrant preserves row `id`; conditional `WHERE status='revoked'` predicate present
- [x] Unique-index backstop `platform_administrators_user_id_active_idx` → 409 (live proof)
- [x] Lock strategy deviation documented (§12, §27 D-1)

**Web**
- [x] All 4 Web routes registered, guarded with `<PlatformAdminGuard fallback={<AccessDenied />}>`, individually routing-tested
- [x] Routes are siblings of `admin/*`, never nested under `/admin/*`
- [x] Nav group driven only by platform authorization, not by tenant permissions (bidirectional test)
- [x] `platformAdminKeys` scoped by `applicationUserId`; zero tenant dimensions; `platformAuthorizationKeys` kept separate and never invalidated
- [x] Mutation invalidation touches only caller-scoped administrators keys
- [x] All three registry files (`i18n.ts`, `resources.d.ts`, `test-setup.ts`) register `platform-admin`
- [x] EN 94 / AR 94 parity; navigation 29 / 29; RTL without `document.dir` in production code
- [x] a11y: `h1`, `th scope`, `aria-label`, `role="dialog"`/`aria-modal`/`aria-labelledby`, `role="alert"`, `role="status"`, Escape handling — all present and measured
- [x] responsive: both wide tables in `overflow-x-auto`; fluid grid/flex layout
- [x] `dangerouslySetInnerHTML` = 0; polling/SSE/refetchInterval = 0

**Data, permissions, dependencies**
- [x] Institution detail 404 returns exactly `INSTITUTION_NOT_FOUND`
- [x] Institution list/detail expose exactly the frozen 8 fields; all three statuses visible; no membership scoping; zero mutations
- [x] Migration 0021 still ABSENT; journal 21 entries, latest `0020_neat_agent_brand`; `db:check` + `db:generate` clean
- [x] Permissions 29; role mappings 55 (11 / 18 / 26)
- [x] Dependencies +0 / +0 / +0; `pnpm-lock.yaml` untouched in window
- [x] Zero `audit_logs` writes for platform operations; Audit Log V1 boundary unchanged
- [x] Zero deleted files, zero facades, zero replaced implementations **by this domain**

**Quality gates**
- [x] typecheck, lint, build green in all four workspaces
- [x] Full suites green: DB 314, API 1541, Web 1414 — **3269 / 3269**
- [x] Focused suites green: 96 + 4 + 26 + 112
- [x] Foundation discovery/guard tests unchanged and green (10 files, 23.2)
- [x] Counts are measured actuals; the one deviation from plan §40 is explained, never padded (§3.3)
- [x] Stale prompt baselines (`1453 / 3125 / 230`, `310 files`, `3227`) documented as superseded, not used
- [x] All deviations documented with rationale (§27)
- [x] All blockers reported — none (§28)
- [x] File inventory confined to plan §33/§34 paths + 1 documented extra test file per phase (§21)
- [x] Closure report written, ending in the required verdict and READY line (§30)

---

## 30. FINAL STATUS AND VERDICT

Measured counts (live vitest JSON this phase — never padded):

```
  DB       314 tests    23 files    93 suites
  API     1541 tests   110 files   491 suites
  WEB     1414 tests   106 files   399 suites
  TOTAL   3269 tests   239 files   983 suites
```

```
PLATFORM ADMIN V1:
VALIDATED / CLOSED

DOMAIN:            PLATFORM ADMIN V1 (platform-global administrator lifecycle
                   + global institution read plane)
RESULT:            PASS
FILES NEW:         31 code/test + 6 markdown records
FILES MODIFIED:    15 (0 in Phase 5)
FILES DELETED:     0 by this domain
ROUTES API:        5 of 5 — all [requireIdentity, requirePlatformAdmin]
ROUTES WEB:        4 of 4 — all <PlatformAdminGuard fallback={<AccessDenied />}>
SERVICES/REPOS:    2 services + 2 repositories
BOOTSTRAP:         library + CLI only — 0 HTTP/web consumers, 4 error codes,
                   3 outcomes, 6/6 operator scenarios
MIGRATIONS:        NONE — journal entries=21, latest=0020_neat_agent_brand,
                   0021 ABSENT, db:check + db:generate = no changes
PERMISSIONS:       29 (unchanged)   ROLE MAPPINGS: 55 (11 / 18 / 26)
DEPENDENCIES:      +0 added / +0 removed / +0 updated / +0 lockfile lines
LOCALIZATION:      platform-admin 94 EN / 94 AR (exact parity),
                   navigation 29 / 29, whole app 369 / 369
AUDIT LOG:         0 writes, no schema change, no boundary change
TESTS:             DB 314 (+10) | API 1541 (+57) | WEB 1414 (+46)
                   | TOTAL 3269 (+113)
TEST FILES:        239 (+7)
TEST SUITES:       983 (+28)
GATES:             20 / 20 PASS (16 workspace + 4 focused)
FLAKY:             none in Phase 5; historical content C4 passed 12/12 here
DEVIATIONS:        26 documented (P1 8, P2 7, P3 7, P4 8) + 6 Phase-5
                   reconciliation notes D-1 … D-6
BLOCKERS:          NONE

NEXT SAFE STEP:
POST-PLATFORM-ADMIN ROADMAP AUDIT — AUDIT ONLY
```

**Full application localization: NOT COMPLETE — domain copy migration deferred.**

READY FOR PLATFORM ADMIN V1 IMPLEMENTATION REVIEW
