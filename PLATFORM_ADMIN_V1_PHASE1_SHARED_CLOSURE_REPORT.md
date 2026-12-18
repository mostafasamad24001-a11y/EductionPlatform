# PLATFORM ADMIN V1 — PHASE 1 SHARED CONTRACTS + ERROR FOUNDATION — CLOSURE REPORT

**Phase:** P1 of PLATFORM ADMIN V1 (shared Zod schemas, shared barrel export, stable error classes, focused tests, full regression proof)
**Authoritative contract:** `PLATFORM-ADMIN-PLAN.md` (ROUND-3 RECONCILED — 2026-09-27, 77 sections, final line `READY FOR PLATFORM ADMIN PLAN REVIEW`)
**Date:** 2026-09-27
**Status:** PASS

---

## A. STATUS SUMMARY

Phase 1 is complete and verified.

| Area | Result |
|------|--------|
| NEW shared production file | 1 — `packages/shared/src/schemas/platform-admin.schema.ts` |
| MODIFIED shared production files | 1 — `packages/shared/src/index.ts` |
| MODIFIED API production files | 1 — `apps/api/src/lib/errors/app-errors.ts` |
| NEW API test files | 1 — `apps/api/src/lib/errors/app-errors.test.ts` (4 tests) |
| Shared schemas exported | 15 schemas + 14 inferred types |
| New error classes | 8 (exact §16 catalog) |
| Operational routes started | **NO — 0 routes, 0 services, 0 repositories** |
| Migration / seed / DB schema changes | **NONE** |
| Web / localization / navigation changes | **NONE** |
| Permission / role-mapping changes | **NONE** |
| Dependency changes | **+0 / +0** |
| Full regression (API → DB → Web) | **ALL PASS — 3160 / 3160** |
| Gate commands | **11 / 11 PASS** |
| Blockers | **NONE** |

**Verdict:** `READY FOR PLATFORM ADMIN V1 PHASE 1 REVIEW`

---

## B. BASELINE RECONCILIATION — LIVE IS AUTHORITY, PROMPT SNAPSHOT IS SUPERSEDED

The Phase 1 task prompt quotes a baseline of **DB 304 / API 1453 / WEB 1368 / TOTAL 3125 / 230 files**, with identity `1363 - 9 + 99 = 1453`.

That snapshot is **stale and formally superseded**. It was captured before Audit Log V1 Phase 2/3 closed. The authoritative live baseline for this phase is the gate evidence written at **2026-09-27T11:39:36Z** to `%TEMP%\gates_summary.json` (with `api_c.json`, `db_c.json`, `web_c.json`):

| Package | Prompt snapshot | **Live authority (used here)** | Delta |
|---------|-----------------|--------------------------------|-------|
| DB tests | 304 | **304** | 0 |
| API tests | 1453 | **1484** | +31 |
| Web tests | 1368 | **1368** | 0 |
| **TOTAL tests** | 3125 | **3156** | **+31** |
| Test files | 230 | **232** | +2 |
| API identity | `1363 - 9 + 99 = 1453` | `1363 + 121 = 1484` | — |

Both arithmetic identities are stated for the record:

- **Superseded:** `1453 - 0 = 1453` ⇒ `304 + 1453 + 1368 = 3125`, files `230`.
- **Authoritative:** `1363 + 121 = 1484` ⇒ `304 + 1484 + 1368 = 3156`, files `232`.

**Live counts are used for every before/after comparison in this report.** The `1453 / 3125 / 230` figures must not be used as a Phase 1 baseline by any downstream phase.

**Prompt §35 drift (documented, not acted upon):** the prompt cites "+52 API / +40 Web tests" and ceilings "DB 314 / API 1505 / Web 1408"; the approved plan says +53 / +46 and 1537 / 1414. Both belong to **later phases (P3/P4)**. Phase 1 stays near DB 304 / API 1484 / Web 1368, and this report records exact actual arithmetic instead of padding toward any projected figure.

---

## C. EXACT FILE INVENTORY — WHAT CHANGED

A repository-wide mtime scan over the Phase 1 window (100 minutes, excluding `node_modules/`, `dist/`, `.git/`, `pgdata/`, `pg.log`, `coverage/`) returned **exactly 7 files**: the 4 code files below, plus 3 pre-existing markdown records from earlier tasks in this session (`PLATFORM-ADMIN-PLAN.md`, `POST-AUDIT-LOG-ROADMAP-AUDIT.md`, `AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md`).

### C.1 NEW production

| # | Path | Bytes | Lines | SHA-256 (first 16) |
|---|------|-------|-------|--------------------|
| 1 | `packages/shared/src/schemas/platform-admin.schema.ts` | 6483 | 169 | `76D23806111E84D6` |

### C.2 MODIFIED production

| # | Path | Bytes | Lines | SHA-256 (first 16) | Change |
|---|------|-------|-------|--------------------|--------|
| 2 | `packages/shared/src/index.ts` | 480 | 12 | `CB14D170D8979E45` | **+1 line** (append) |
| 3 | `apps/api/src/lib/errors/app-errors.ts` | 22550 | 696 | `2DCD1A42506273F3` | **+84 lines / +2489 bytes** (append only) |

### C.3 NEW test

| # | Path | Bytes | Lines | SHA-256 (first 16) |
|---|------|-------|-------|--------------------|
| 4 | `apps/api/src/lib/errors/app-errors.test.ts` | 4993 | 148 | `62E6A84EA0937FB8` |

### C.4 NEW report

| # | Path |
|---|------|
| 5 | `PLATFORM_ADMIN_V1_PHASE1_SHARED_CLOSURE_REPORT.md` (this file) |

### C.5 Files verified NOT touched (mtime scan + content assertions)

`apps/api/src/app.ts` · `apps/api/src/lib/errors/map-pg-error.ts` · everything under `packages/database/` · everything under `apps/web/` · `pnpm-lock.yaml` · every package `package.json` · every existing test file except the new one.

Line-ending check: all 4 changed code files are **LF-only** (CRLF count = 0).

---

## D. SHARED SCHEMA INVENTORY — 15 SCHEMAS, 14 TYPES

All names are exported from `@education-template/shared`.

### D.1 Enums / primitives (§15.1)

| Export | Definition | Source |
|--------|------------|--------|
| `platformAdministratorStatusSchema` | `z.enum(["active", "revoked"])` | local — mirrors `platform_administrators.status` CHECK |
| `institutionStatusSchema` | `z.enum(["active", "suspended", "archived"])` | **reused + re-exported**, single source `schemas/me-institutions.schema.ts` |
| `institutionDefaultLanguageSchema` | `z.enum(["en", "ar"])` | local — mirrors `institutions.default_language` drizzle column enum |
| `PlatformAdministratorStatus`, `InstitutionDefaultLanguage` | inferred types | — |

`institutionStatusSchema` is **imported and re-exported, never duplicated**. It is also still exported by `barrels/auth.ts`. Both paths resolve to the *same* declaration, so no export ambiguity arises (empirically confirmed: shared `typecheck` and `build` both exit 0; `dist/index.js` exports it exactly once).

### D.2 Params (§15.2)

| Export | Shape |
|--------|-------|
| `revokePlatformAdministratorParamsSchema` | `{ platformAdministratorId: uuid }` — `.strict()` |
| `platformInstitutionIdParamsSchema` | `{ institutionId: uuid }` — `.strict()` |

### D.3 Request (§15.2)

| Export | Shape |
|--------|-------|
| `grantPlatformAdministratorRequestSchema` | `{ applicationUserId: uuid }` — `.strict()` |

### D.4 Query (§15.2)

| Export | Shape |
|--------|-------|
| `listPlatformAdministratorsQuerySchema` | `{ limit: coerce int 1..100 = 20, offset: coerce int ≥0 = 0, status?: active\|revoked }` — `.strict()` |
| `listPlatformInstitutionsQuerySchema` | `{ limit: coerce int 1..100 = 20, offset: coerce int ≥0 = 0, status?: active\|suspended\|archived }` — `.strict()` |

### D.5 Response (§15.3)

| Export | Shape |
|--------|-------|
| `platformAdministratorItemSchema` | `{ id, applicationUserId, status, grantedAt, revokedAt: string\|null, createdAt, updatedAt, user: { email, displayName: string\|null, status } }` |
| `listPlatformAdministratorsResponseSchema` | `{ items, total, limit, offset, hasMore }` |
| `grantPlatformAdministratorResponseSchema` | `{ administrator, created }` |
| `revokePlatformAdministratorResponseSchema` | `{ administrator }` |
| `platformInstitutionItemSchema` | `{ id, name, slug, status, defaultLanguage, timezone, createdAt, updatedAt }` |
| `listPlatformInstitutionsResponseSchema` | `{ items, total, limit, offset, hasMore }` |
| `platformInstitutionDetailResponseSchema` | `{ institution }` |

### D.6 Type exports (14)

`PlatformAdministratorStatus`, `InstitutionDefaultLanguage`, `RevokePlatformAdministratorParams`, `PlatformInstitutionIdParams`, `GrantPlatformAdministratorRequest`, `ListPlatformAdministratorsQuery`, `ListPlatformInstitutionsQuery`, `PlatformAdministratorItem`, `ListPlatformAdministratorsResponse`, `GrantPlatformAdministratorResponse`, `RevokePlatformAdministratorResponse`, `PlatformInstitutionItem`, `ListPlatformInstitutionsResponse`, `PlatformInstitutionDetailResponse`.

### D.7 Style conformance

The module follows `announcement.schema.ts` (the closest existing full-CRUD domain): local `uuid` / `instant` (`z.string().datetime({ offset: true })`) helpers, shared `pagination` literal with `z.coerce`, `.strict()` on every object schema, section banners, and `export type X = z.infer<...>` grouped at the bottom. Cross-schema imports inside `packages/shared/src/schemas/` are an established pattern (`assignment.schema.ts`, `attendance.schema.ts`, `authorization-context.schema.ts`, `scheduled-session.schema.ts` all do it).

---

## E. VALIDATION CONTRACTS — VERIFIED BEHAVIOR

Assertions below were executed against the **built** `packages/shared/dist/index.js` (i.e. the artifact consumers actually import).

| Contract | Result |
|----------|--------|
| `listPlatformAdministratorsQuerySchema.parse({})` → `{ limit: 20, offset: 0 }` | **PASS** |
| `.parse({ status: "active", limit: "50", offset: "10" })` coerces strings → `{ limit: 50, offset: 10, status: "active" }` | **PASS** |
| `limit: 0` rejected (min 1) | **PASS** |
| `limit: 101` rejected (max 100) | **PASS** |
| `offset: -1` rejected (min 0) | **PASS** |
| `status: "x"` rejected (enum) | **PASS** |
| unknown key `{ foo: 1 }` rejected (`.strict()`) | **PASS** |
| `grantPlatformAdministratorRequestSchema` accepts valid UUID | **PASS** |
| … rejects malformed UUID | **PASS** |
| … rejects extra key `email` (plan §9 "No: email, role, tenant id, membership id, status body, arbitrary metadata") | **PASS** |
| `revokePlatformAdministratorParamsSchema` accepts `platformAdministratorId` UUID | **PASS** |
| … rejects wrong key `administratorId` | **PASS** |
| `listPlatformInstitutionsQuerySchema` accepts `status: "suspended"` | **PASS** |
| … rejects `status: "revoked"` (not an institution status) | **PASS** |
| `platformAdministratorItemSchema` accepts a full item with `revokedAt: null` | **PASS** |
| … rejects missing `revokedAt` | **PASS** |
| `platformInstitutionItemSchema` accepts `defaultLanguage: "ar"` | **PASS** |
| … rejects `defaultLanguage: "fr"` | **PASS** |
| `listPlatformAdministratorsResponseSchema` requires `total` | **PASS** (rejects when `total` omitted) |
| All 15 schemas reachable from `@education-template/shared` | **PASS** (0 missing of 15) |

**No text search, no sort parameter, no tenant filter** exist in either query schema (plan §19).

---

## F. ERROR CATALOG — 8 NEW CLASSES (§16)

Appended to `apps/api/src/lib/errors/app-errors.ts` after line 610 as a single clearly-bannered block. Lines 1–610 are **byte-identical** to the pre-edit file (reconstructed prefix = 20059 bytes + trailing LF = the recorded 20060 bytes).

| HTTP | Class | Code | Message |
|------|-------|------|---------|
| 403 | `PlatformAdminSelfRevokeForbiddenError` | `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN` | Cannot revoke your own platform administrator access |
| 403 | `PlatformAdminTargetInactiveError` | `PLATFORM_ADMIN_TARGET_INACTIVE` | Target user account is not active |
| 404 | `PlatformAdminNotFoundError` | `PLATFORM_ADMIN_NOT_FOUND` | Platform administrator not found |
| 404 | `ApplicationUserNotFoundError` | `APPLICATION_USER_NOT_FOUND` | Application user not found |
| 404 | `InstitutionNotFoundError` | `INSTITUTION_NOT_FOUND` | Institution not found |
| 409 | `PlatformAdminAlreadyActiveError` | `PLATFORM_ADMIN_ALREADY_ACTIVE` | User is already an active platform administrator |
| 409 | `PlatformAdminAlreadyRevokedError` | `PLATFORM_ADMIN_ALREADY_REVOKED` | Platform administrator access is already revoked |
| 409 | `PlatformAdminLastActiveError` | `PLATFORM_ADMIN_LAST_ACTIVE` | Cannot revoke the last active platform administrator |

**Hierarchy conformance** (existing style: concrete class extends `ForbiddenError` / `NotFoundError` / `ConflictError`):

- 403 ×2 → extend `ForbiddenError`
- 404 ×3 → extend `NotFoundError`
- 409 ×3 → extend `ConflictError`

**Uniqueness verification (scripted):** all 10 Platform Admin codes appear **exactly once** across `app-errors.ts`; all 80 exported class names are unique; each of the 8 new codes appears in no other source file outside `app-errors.ts` and its own test.

**`InstitutionNotFoundError` decision (plan §16, round-2 resolved):** no reusable 404 existed. Pre-existing institution codes are `INSTITUTION_CONTEXT_REQUIRED`, `INVALID_INSTITUTION_CONTEXT`, `INSTITUTION_ACCESS_DENIED`, `INSTITUTION_SUSPENDED`, `INSTITUTION_ARCHIVED`, `INSTITUTION_MEMBERSHIP_NOT_FOUND` — none is a detail-lookup 404. `INSTITUTION_NOT_FOUND` has zero other occurrences in `apps/` and `packages/`. The class was therefore added.

**`map-pg-error.ts`: untouched.** The `platform_administrators_user_id_active_idx` → `PlatformAdminAlreadyActiveError` branch (plan §16) is explicitly **P3 scope** and was not written.

---

## G. PRESERVED / UNCHANGED CONTRACTS

| Contract | Evidence |
|----------|----------|
| `PlatformAdminRequiredError` → `PLATFORM_ADMIN_REQUIRED` / 403 / "Platform administrator access required" | unchanged; asserted in `app-errors.test.ts` |
| `PlatformAdminRevokedError` → `PLATFORM_ADMIN_REVOKED` / 403 / "Platform administrator access has been revoked" | unchanged; asserted in `app-errors.test.ts` |
| `PERMISSION_KEYS` length = **29** | scripted check PASS |
| Role mappings (student 11 / teacher 18 / admin 26 = 55) | seed + shared schema files untouched (mtime) |
| Migration journal `entries` = **21**, latest tag `0020_neat_agent_brand` | scripted check PASS |
| No `0021*` migration file | scripted check PASS |
| No platform-admin file in `packages/database/drizzle/` | scripted check PASS |
| `app.ts` `app.register(` count = **35**, no `platformAdminRoutes` | scripted check PASS |
| `map-pg-error.ts` contains no `PlatformAdminAlreadyActive` | scripted check PASS |
| Dependency delta **+0 / +0** | `pnpm-lock.yaml` and all `package.json` files untouched in window; `packages/shared` deps = `{ zod: ^3.24.4 }`, devDeps = `{ typescript: ^5.8.3 }` unchanged |
| No build number introduced | none written |

---

## H. WHAT PHASE 1 DELIBERATELY DID NOT START

Verified by existence checks:

| Surface | State |
|---------|-------|
| `apps/api/src/modules/platform-admin/` directory | **does not exist** |
| `platform-admin.routes.ts` / `.service.ts` / `.repository.ts` / `platform-institution.*.ts` | **do not exist** |
| `apps/api/src/app.ts` registration | **absent** |
| `packages/database/src/seeds/platform-admin-seed.ts` | **does not exist** |
| `packages/database/src/seeds/seed-platform-admin.ts` | **does not exist** |
| `packages/database/tests/platform-admin-lifecycle.db.test.ts` | **does not exist** |
| `packages/database/package.json` script `db:seed:platform-admin` | **not added** |
| `apps/web/src/features/platform-admin/` | **does not exist** |
| Localization `platform-admin.json` (en/ar) | **not created** |
| Nav keys, route keys, i18n namespace, `resources.d.ts` entry | **not touched** |
| `map-pg-error.ts` narrowing | **not touched** |
| Audit-log boundary / audit log schema | **not touched** |
| `packages/database/src/schema/**` | **not touched** |
| Tenant permissions / role mappings | **not touched** |
| Impersonation / Institution Config surface | **not created** |

**Operational routes: NOT STARTED. 0 of 5 planned routes exist.**

---

## I. GATE RESULTS — 11 / 11 PASS

Executed in the prompt's §34 order (shared → api → database), then full suites **API → DB → Web sequentially** (never concurrent on the same `TEST_DATABASE_URL`).

| # | Gate | Command | Result |
|---|------|---------|--------|
| 1 | Shared typecheck | `pnpm --filter @education-template/shared typecheck` | **EXIT 0** |
| 2 | Shared build | `pnpm --filter @education-template/shared build` | **EXIT 0** |
| 3 | API typecheck | `pnpm --filter @education-template/api typecheck` | **EXIT 0** |
| 4 | API lint | `pnpm --filter @education-template/api lint` (`eslint src/`, root `eslint.config.mjs`) | **EXIT 0** |
| 5 | API build | `pnpm --filter @education-template/api build` (`tsc --project tsconfig.build.json`) | **EXIT 0** |
| 6 | Database typecheck | `pnpm --filter @education-template/database typecheck` | **EXIT 0** |
| 7 | Database schema check | `pnpm --filter @education-template/database db:check` | **EXIT 0** — `Everything's fine 🐶🔥` |
| 8 | Database generate (drift) | `pnpm --filter @education-template/database db:generate` | **EXIT 0** — `No schema changes, nothing to migrate 😴` |
| 9 | **API full suite** | `vitest run --reporter=json` | **EXIT 0** — 1488 / 1488 pass |
| 10 | **DB full suite** | `vitest run --config vitest.config.db.ts --reporter=json` | **EXIT 0** — 304 / 304 pass |
| 11 | **Web full suite** | `vitest run --reporter=json` | **EXIT 0** — 1368 / 1368 pass |

Evidence files: `%TEMP%\gates_summary.json`, `api_c.json`, `db_c.json`, `web_c.json` (before) and `%TEMP%\p1_api_after2.json`, `p1_db_after.json`, `p1_web_after.json` (after).

Gate 8 confirms **zero migration drift**: the Phase 1 schema file introduced no DB-side change.

---

## J. TEST ARITHMETIC — BEFORE / AFTER

| Package | Before (files / suites / tests) | After (files / suites / tests) | Δ files | Δ suites | Δ tests |
|---------|--------------------------------|--------------------------------|---------|----------|---------|
| Database | 22 / 91 / 304 | 22 / 91 / 304 | 0 | 0 | **0** |
| API | 106 / 477 / 1484 | 107 / 479 / 1488 | +1 | +2 | **+4** |
| Web | 104 / 387 / 1368 | 104 / 387 / 1368 | 0 | 0 | **0** |
| **TOTAL** | **232 / 955 / 3156** | **233 / 957 / 3160** | **+1** | **+2** | **+4** |

Arithmetic:

- Before: `304 + 1484 + 1368 = 3156` ✓ ; files `22 + 106 + 104 = 232` ✓
- After: `304 + 1488 + 1368 = 3160` ✓ ; files `22 + 107 + 104 = 233` ✓
- Delta: `3160 - 3156 = 4` ✓ ; `233 - 232 = 1` ✓

**Cause of the delta (isolated, verified):** a per-file diff of `api_c.json` vs `p1_api_after2.json` shows **exactly one added file** — `lib/errors/app-errors.test.ts (4 tests)` — **zero removed files, zero changed test counts in every other file.** The +2 suites = +1 file-level suite +1 new `describe` block (confirmed: distinct top-level describes went 319 → 320; a constant +6 offset between computed and reported suite counts is stable across both runs).

**Projection guard (prompt §35):** actual DB 304 / API 1488 / Web 1368 are all well below the stated ceilings DB 314 / API 1505 / Web 1408. Web gained **0** tests (not +40/+46). No counts were padded or fabricated.

---

## K. HOW §32 / §33 WERE SATISFIED (FOCUSED TEST DECISIONS)

### K.1 Shared schema tests — §32 fallback branch chosen

**Finding:** `packages/shared` has **zero test infrastructure** — no `test` script (scripts are exactly `build`, `typecheck`, `lint`, `clean`), no vitest dependency, and zero `*.test.ts` files anywhere in the package.

**Decision:** follow the §32 fallback branch — *do not invent a new test architecture* — and prove correctness via:

1. `tsc --noEmit` typecheck (EXIT 0)
2. `tsc --project tsconfig.json` build (EXIT 0)
3. Runtime parse checks executed against the **built artifact** (recorded in §E) — these are the §32 "focused parse checks where repository convention supports them", run as evidence rather than committed as a test file, because the only repository convention for shared-schema parse assertions is `apps/api/src/modules/<domain>/*.contract.test.ts`, and plan §33.4 freezes that inventory at **3 API test files** for a domain that does not exist yet.

**Honest coverage statement:** the 15 P1 schemas are covered by **type + build for structure** and by **§E runtime evidence for parse behavior**, but there is **no committed automated test** asserting their parse contracts until Phase 3 (`platform-admin.routes.http.integration.test.ts` — 38 tests — and `platform-admin.service.test.ts` — 8 tests, per plan §38). This is a known, accepted gap for P1, not an oversight.

**Decision point deferred to P3:** whether to add `platform-admin.contract.test.ts` (a 4th API test file beyond plan §33.4's frozen 3) or to fold schema assertions into the two frozen §33.4 files.

### K.2 Error class tests — §33 unit branch chosen

**Finding:** `app-errors.ts` has **no direct unit suite**. It is imported by 36 test files, but every one is a *consumer* test (routing, service, authorization, `map-pg-error.ts`); none asserts the class catalogue itself. `apps/api/src/lib/errors/` already hosts a colocated unit test, `map-pg-error.test.ts`.

**Decision (§33 branch 1, adapted):** create `apps/api/src/lib/errors/app-errors.test.ts` beside the existing colocated unit test. It asserts exact HTTP status, error code, message, `name`, and `AppError` subclass for all 8 new classes, re-asserts the 2 pre-existing platform-admin errors as unchanged, and asserts code/name uniqueness. **No routes were created, and no operational behavior was fabricated** — the assertions are pure value checks on objects that already exist.

**Consequence:** `app-errors.test.ts` is a 4th API test file versus plan §33.4's frozen list of 3. This is authorized by Phase 1 §33/§35 ("legitimate small shared/error unit tests alter collection counts") and is recorded as deviation **N-2**.

---

## L. TEST INVENTORY — THE 4 NEW ASSERTIONS

`apps/api/src/lib/errors/app-errors.test.ts` — 4 tests, all pass:

| # | Test | Asserts |
|---|------|---------|
| 1 | declares exactly the eight frozen error contracts with exact status, code, message, and name | `cases` length = 8; for each: `instanceof AppError`, `instanceof Error`, exact `statusCode` (403/404/409), exact `code`, exact `message`, exact `name` |
| 2 | routes every new error through the correct AppError hierarchy | 403×2 `instanceof ForbiddenError`, 404×3 `instanceof NotFoundError`, 409×3 `instanceof ConflictError`, plus both pre-existing errors `instanceof ForbiddenError` |
| 3 | keeps the pre-existing platform administrator errors unchanged | exact code/status/message/name for `PLATFORM_ADMIN_REQUIRED` and `PLATFORM_ADMIN_REVOKED` |
| 4 | emits no duplicate error codes across the new Platform Admin errors | `Set(codes).size === 8`, `Set(names).size === 8` |

---

## M. FLAKY / UNRELATED FAILURE — FULLY DOCUMENTED

The **first** API full-suite run (`%TEMP%\p1_api_after.json`) reported `1487 passed / 1 failed`:

```
FILE: apps/api/src/modules/content/content.concurrency.integration.test.ts
TEST: content real PostgreSQL concurrency (C1–C10) C4: Content create vs SO delete
      → serial, create fails if SO deleted
ERROR: AssertionError: expected false to be true
       at content.concurrency.integration.test.ts:247:8
```

**Assessment — unrelated to Phase 1:**

1. Phase 1 touches no content-module file, no service, no repository, no schema, and no test other than the new `app-errors.test.ts`.
2. The failing assertion is a live-PostgreSQL **timing/race** assertion (`C4`).
3. **Isolated re-run of that file alone: 12 / 12 PASS, `success: true`, EXIT 0** (`%TEMP%\p1_content_rerun.json`).
4. **Second full API run: 1488 / 1488 PASS, EXIT 0** (`%TEMP%\p1_api_after2.json`).

Conclusion: pre-existing parallelism-sensitive flake, not a Phase 1 regression. The final reported API gate is the clean second run. **No test was skipped, retried in the report, or deleted.**

---

## N. DEVIATIONS

| ID | Deviation | Rationale | Risk |
|----|-----------|-----------|------|
| **N-1** | `packages/shared/src/index.ts` line 12 is `export * from "./schemas/platform-admin.schema.js"` — the file's first **non-barrel** export (lines 1–11 are `./barrels/*.js`) | Mandated by plan §34.1 ("export the `platform-admin.schema` module") and §33.1 (Shared NEW = exactly 1 file). Creating a 12th barrel file would have exceeded the frozen NEW inventory. | None — typecheck, build, and runtime import all pass; `institutionStatusSchema` resolves to a single declaration from both `barrels/auth.ts` and the new module, so no ambiguity error. |
| **N-2** | New API test file `app-errors.test.ts` (4th API test file vs plan §33.4's frozen 3) | Prompt §33 requires error-contract coverage in P1; no direct unit suite exists; colocated precedent (`map-pg-error.test.ts`) exists. | Low — adds only assertions on existing values; +4 tests, fully accounted in §J. |
| **N-3** | No committed shared-schema tests | `packages/shared` has no test script, no test runner, zero test files; adding one would violate §32's "do NOT invent a new test architecture" and §33.1's 1-file NEW inventory. Proven via typecheck + build + §E runtime evidence. | Accepted P1 gap; closes in P3 (see §K.1). |
| **N-4** | `institutionDefaultLanguageSchema = z.enum(["en", "ar"])` added as a third local primitive (§15.1 lists only two) | Plan §15.3 specifies `defaultLanguage` with no type. Mirrors the drizzle column enum `text("default_language", { enum: ["en", "ar"] })`. Grep confirmed **no** existing shared schema, API, or Web code defines `defaultLanguage`. | None in P1; must be revisited if the language enum ever grows. |
| **N-5** | `user.status` typed with `accountStatusSchema` (`invited\|active\|suspended\|deactivated`) rather than a new enum | Instruction: *"use the live `application_users` status contract rather than inventing a new incompatible enum."* `accountStatusSchema` (`schemas/invitations.schema.ts`) exactly matches the DB CHECK. | None. |
| **N-6** | `total: z.number().int().min(0)` added to both list responses | Required by plan §19 (`{ items, total, limit, offset, hasMore }`). **No existing shared schema uses `total`** — `announcement`/`report` list responses carry only `items/limit/offset/hasMore`; `paginationMetaSchema` (`api.schema.ts`) uses `page/pageSize/total/totalPages` and is unused by feature schemas. Intentional, frozen-plan-mandated addition. | None in P1 (no consumer yet). |
| **N-7** | `.strict()` on every object schema including responses | Follows `announcement.schema.ts`. Makes plan §8/§9 "No search/sort/tenant filter" and "No email/role/tenant id/membership id/status body/metadata" **machine-enforceable** rather than merely documented. | P3 services must return exactly the frozen field set; any extra field will 500-fail at parse. This is intended. |
| **N-8** | Baseline authority: live `1484/3156/232` used instead of prompt's `1453/3125/230` | Prompt §35 itself instructs: use the repository's live gate results and document the stale figure rather than padding counts. Live gate evidence is timestamped 2026-09-27T11:39:36Z. | None — both identities recorded in §B. |

**No other file was created, modified, or deleted.** File inventory deviation from plan §33/§34 is therefore: **+1 test file (N-2) and +1 report file**, both outside the plan's *production* inventories.

---

## O. STATUS BLOCK

```
PHASE:            PLATFORM ADMIN V1 — PHASE 1 (shared contracts + error foundation)
SCOPE:            packages/shared schemas + barrel export, apps/api error classes, focused tests
RESULT:           PASS
FILES NEW:        2 production + 1 test + 1 report
FILES MODIFIED:   2 production (index.ts, app-errors.ts) — append-only
FILES DELETED:    0
ROUTES:           0 of 5  — NOT STARTED
OPERATIONAL ROUTES: NOT STARTED
SERVICES/REPOS:   0
SEED / MIGRATION: NONE — journal entries=21, latest=0020_neat_agent_brand, db:generate = no changes
PERMISSIONS:      29 (unchanged)   ROLE MAPPINGS: 55 (unchanged)
DEPENDENCIES:     +0 added / +0 removed / +0 updated
GATES:            11 / 11 PASS
TESTS:            DB 304 (±0) | API 1488 (+4) | Web 1368 (±0) | TOTAL 3160 (+4)
TEST FILES:       233 (+1)
FLAKY:            1 unrelated live-DB race (content C4) — isolated re-run 12/12, full re-run 1488/1488
DEVIATIONS:       8 (N-1 … N-8), all documented with rationale
BLOCKERS:         NONE
```

---

## P. NEXT SAFE STEP + VERDICT

### Next safe step

```
PLATFORM ADMIN V1 PHASE 2 — DATABASE BOOTSTRAP + LIFECYCLE FOUNDATION
```

Phase 2 may begin. Its expected surface (per plan §49/§50) is `packages/database` only: the Platform Admin seed library + CLI entry + `db:seed:platform-admin` script in `packages/database/package.json`, plus the Phase 2 lifecycle DB test. It must **not** open routes, services, repositories, or Web work before Phase 3.

### Acceptance checklist (Phase 1)

- [x] `packages/shared/src/schemas/platform-admin.schema.ts` created, matching plan §15 exactly
- [x] All 15 schemas and 14 types exported from `@education-template/shared`
- [x] `institutionStatusSchema` reused (single source, not duplicated)
- [x] Request/query `.strict()` enforces the §8/§9 "No" lists
- [x] Pagination: limit default 20, max 100, min 1; offset default 0, min 0; coercion from query strings
- [x] `status` filters: platform-admin `active|revoked`; institution `active|suspended|archived`; omitted = no filter
- [x] List responses carry `{ items, total, limit, offset, hasMore }`
- [x] Grant request is exactly `{ applicationUserId: uuid }` — no email, role, tenant, membership, status, metadata
- [x] Revoke params use `platformAdministratorId` (matches route `:platformAdministratorId`)
- [x] Institution detail params use `institutionId`
- [x] Exactly 8 new error classes, exact codes/messages/statuses of plan §16
- [x] `InstitutionNotFoundError` / `INSTITUTION_NOT_FOUND` added (no reusable 404 existed)
- [x] `PLATFORM_ADMIN_REQUIRED` and `PLATFORM_ADMIN_REVOKED` unchanged
- [x] `map-pg-error.ts` untouched
- [x] `apps/api/src/app.ts` untouched — no route registration
- [x] No `apps/api/src/modules/platform-admin/` directory created
- [x] No seed file, no `0021` migration, no `db:seed:platform-admin` script
- [x] No `packages/database/src/schema/**` edit; `db:generate` reports no schema changes
- [x] Migration journal still 21 entries, latest `0020_neat_agent_brand`
- [x] Permissions still 29; role mappings still 55
- [x] No dependency added, removed, or updated; `pnpm-lock.yaml` untouched
- [x] No Web, navigation, or localization change
- [x] No audit-log change; no tenant-permission change
- [x] No impersonation or Institution Config surface
- [x] Focused tests added and passing (4 / 4)
- [x] Shared typecheck + build pass
- [x] API typecheck + lint + build pass
- [x] Database typecheck + `db:check` + `db:generate` pass
- [x] Full API suite passes (1488 / 1488)
- [x] Full DB suite passes (304 / 304)
- [x] Full Web suite passes (1368 / 1368)
- [x] Test counts stay near baseline — DB ±0, API +4, Web ±0, TOTAL 3160
- [x] Stale baseline `1453 / 3125 / 230` documented as superseded, not used
- [x] All deviations (N-1 … N-8) documented with rationale
- [x] All blockers reported (none)
- [x] File inventory confined to P1-allowed paths
- [x] Closure report written with sections A–P

**PHASE 1 STATUS: PASS — ALL GATES GREEN, ZERO BLOCKERS.**

READY FOR PLATFORM ADMIN V1 PHASE 1 REVIEW
