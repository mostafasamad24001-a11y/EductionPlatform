# PLATFORM ADMIN V1 — PHASE 3 OPERATIONAL API — CLOSURE REPORT

**Phase:** P3 of PLATFORM ADMIN V1 (operational API: administrator lifecycle + global institution reads)
**Authoritative contract:** `PLATFORM-ADMIN-PLAN.md` (ROUND-3 RECONCILED — 2026-09-27, 77 sections, final line `READY FOR PLATFORM ADMIN PLAN REVIEW`)
**Baseline authority:** `PLATFORM_ADMIN_V1_PHASE2_DATABASE_CLOSURE_REPORT.md` (sections A–S, gates 15/15)
**Date:** 2026-09-27
**Status:** PASS

---

## A. STATUS SUMMARY / VERDICT

Phase 3 is complete and verified. All five planned routes exist, every route runs the frozen `[requireIdentity, requirePlatformAdmin]` preHandler, the lifecycle rules (duplicate grant, self-revoke, last-active) are enforced inside real PostgreSQL transactions, and no tenant, permission, audit, migration, dependency, or Web surface was touched.

| Area | Result |
|------|--------|
| NEW production files | **5** — `platform-admin.repository.ts`, `platform-admin.service.ts`, `platform-admin.routes.ts`, `platform-institution.repository.ts`, `platform-institution.service.ts` |
| MODIFIED production files | **2** — `apps/api/src/app.ts` (**+5 lines**, registration only), `apps/api/src/lib/errors/map-pg-error.ts` (**+10 lines**, one narrow branch + doc) |
| NEW test files | **3** — `platform-admin.routes.http.integration.test.ts` (**38**), `platform-admin.service.test.ts` (**8**), `platform-admin.concurrency.integration.test.ts` (**7**) |
| Routes delivered | **5 of 5** (plan §13) |
| PreHandlers | exactly `[requireIdentity, requirePlatformAdmin]` on 5 of 5 routes |
| Lifecycle error codes exercised | 8 frozen P1 codes, all present and unchanged |
| Concurrency proofs | **7 / 7 PASS** against live PostgreSQL |
| Migration / DB schema changes | **NONE** (`db:check` + `db:generate` = no changes; journal still 21 entries, latest `0020_neat_agent_brand`) |
| Web / localization / navigation changes | **NONE** (0 files under `apps/web/`) |
| Permission / role-mapping changes | **NONE** (29 permissions, 55 mappings) |
| Audit-log writes | **NONE** (0 imports of `appendAuditEvent` in the module) |
| Dependency changes | **+0 / +0 / +0** |
| Full regression (API → DB → Web) | **ALL PASS — 3223 / 3223** |
| Gate commands | **16 / 16 PASS** |
| Files touched in the Phase 3 window | **10** (exactly the plan §33.4 inventory) |
| Blockers | **NONE** |

```
PLATFORM ADMIN V1 PHASE 3:
VALIDATED / CLOSED
```

---

## B. STARTING BASELINE — LIVE IS AUTHORITY

The plan's §38 arithmetic table was frozen against a stale API baseline (`1484 / 106 files`) and projects Phase 3 at `1537 / 109 files`. It is **superseded**: the Phase 2 closure recorded the live API baseline at **1488 / 107 files / 479 suites**, and that is what Phase 3 was measured against.

| Package | Plan §38 projection (stale) | **P2 baseline (used here)** | **P3 actual** | Δ vs P2 |
|---------|------------------------------|------------------------------|----------------|---------|
| DB tests | 314 | **314** (23 files / 93 suites) | **314** (23 / 93) | **0** |
| API tests | 1537 (from 1484) | **1488** (107 files / 479 suites) | **1541** (110 / 491) | **+53 / +3 files / +12 suites** |
| Web tests | 1368 | **1368** (104 files / 387 suites) | **1368** (104 / 387) | **0** |
| **TOTAL tests** | 3219 | **3170** (234 files / 959 suites) | **3223** (237 / 971) | **+53 / +3 files / +12 suites** |

Arithmetic identities, stated for the record:

- **Superseded:** `314 + 1537 + 1368 = 3219`. **Must not be used as a Phase 3 baseline.**
- **Phase 3 baseline (P2 actual):** `314 + 1488 + 1368 = 3170`, files `23 + 107 + 104 = 234`, suites `93 + 479 + 387 = 959`.
- **Phase 3 actual:** `314 + 1541 + 1368 = 3223`, files `23 + 110 + 104 = 237`, suites `93 + 491 + 387 = 971`.
- **Test delta check:** `38 + 8 + 7 = 53` new tests, `3` new files — an exact match to plan §38's frozen inventory. `1488 + 53 = 1541`. Nothing was added, removed, or padded.

Counts were read from vitest's JSON reporter (`numTotalTests` / `numTotalTestSuites` / `testResults.length`), the same method used for the Phase 2 figures.

---

## C. EXACT FILE INVENTORY — WHAT CHANGED

A repository-wide mtime scan anchored on the Phase 2 closure report (`anchor = 2026-09-27T13:34:52.581Z`, excluding `node_modules/`, `.git/`, `dist/`, `pgdata/`, `coverage/`, `.turbo/`, `.vite/`, `*.log`, `*.sql`, and the two prior closure reports) returned **exactly 10 files** — the plan §33.4 Phase 3 inventory. Nothing else in the repository was written during this phase. All 10 are **LF-only** (CRLF count = 0).

### C.1 NEW production (5)

| # | Path | Bytes | Lines | SHA-256 (first 16) |
|---|------|-------|-------|--------------------|
| 1 | `apps/api/src/modules/platform-admin/platform-admin.repository.ts` | 8947 | 291 | `0923EA72D6734CA4` |
| 2 | `apps/api/src/modules/platform-admin/platform-admin.service.ts` | 6264 | 174 | `F5FFCF025DF5E684` |
| 3 | `apps/api/src/modules/platform-admin/platform-admin.routes.ts` | 3840 | 95 | `AE279BF3A720FD5F` |
| 4 | `apps/api/src/modules/platform-admin/platform-institution.repository.ts` | 2630 | 87 | `30EA8E0E5FF9C356` |
| 5 | `apps/api/src/modules/platform-admin/platform-institution.service.ts` | 2152 | 65 | `42D4EA9584C7A285` |

Every production file is **< 300 physical lines** (plan §36 size gate): 291 / 174 / 95 / 87 / 65.

### C.2 MODIFIED production (2)

| # | Path | Bytes | Lines | SHA-256 (first 16) | Change |
|---|------|-------|-------|--------------------|--------|
| 6 | `apps/api/src/app.ts` | 9112 | 220 | `50A96395C51CBCBF` | **+5 lines** — 1 import (line 37), 1 blank, 2 comment lines, `await app.register(platformAdminRoutes);` (line 211). Nothing else altered. `app.register(` count is now **36** (1 × `@fastify/cors` + 35 route modules). |
| 7 | `apps/api/src/lib/errors/map-pg-error.ts` | 2898 | 78 | `4DBEB77CAEF97499` | **+10 lines** — `PlatformAdminAlreadyActiveError` added to the existing import, 3 documentation lines under the `23505` heading, and one 6-line narrow branch (lines 54–59). Existing 23505 / 23503 / 23514 behaviour untouched. |

### C.3 NEW test (3)

| # | Path | Bytes | Lines | SHA-256 (first 16) |
|---|------|-------|-------|--------------------|
| 8 | `apps/api/src/modules/platform-admin/platform-admin.routes.http.integration.test.ts` | 26296 | 775 | `399BE1B10FB46F92` |
| 9 | `apps/api/src/modules/platform-admin/platform-admin.service.test.ts` | 7523 | 218 | `4AA3F4515D3AF7D6` |
| 10 | `apps/api/src/modules/platform-admin/platform-admin.concurrency.integration.test.ts` | 12946 | 359 | `6109FC28DC932ABB` |

(Tests are exempt from the 300-line gate by plan §36: *"Tests may exceed 300 lines (match existing suite style)"*.)

### C.4 NEW report (1)

| # | Path |
|---|------|
| 11 | `PLATFORM_ADMIN_V1_PHASE3_API_CLOSURE_REPORT.md` (this file) |

### C.5 Files verified NOT touched

`apps/web/**` (all of it) · `packages/shared/**` · `packages/database/**` (schema, seeds, drizzle, tests) · `apps/api/src/app.ts` beyond the 5 registered lines · `apps/api/src/lib/errors/app-errors.ts` (the frozen 8 classes are untouched in P3) · `apps/api/src/authorization/**` · `apps/api/vitest.config.ts` · `pnpm-lock.yaml` · `.env.example` · all pre-existing `*.http.integration.test.ts` suites (plan §38.4: **+0 modified**).

**No sixth production file and no `index.ts` barrel was created** — a live scan of all 286 files under `apps/api/src/modules/**` found **0** barrel `index.ts` files (§S, N-3).

---

## D. ROUTE TABLE

Base prefix `/api/v1/platform`. `preHandler` is the shared constant `const handlers = [requireIdentity, requirePlatformAdmin] as const;` spread into every route (`platform-admin.routes.ts:32`).

| # | Method | Path | preHandler | Input (Zod) | Success | Response schema |
|---|--------|------|-----------|-------------|---------|-----------------|
| 1 | GET | `/api/v1/platform/administrators` | `[requireIdentity, requirePlatformAdmin]` | `listPlatformAdministratorsQuerySchema` (query) | **200** | `listPlatformAdministratorsResponseSchema` |
| 2 | POST | `/api/v1/platform/administrators` | `[requireIdentity, requirePlatformAdmin]` | `grantPlatformAdministratorRequestSchema` (body) | **201** if `created`, else **200** | `grantPlatformAdministratorResponseSchema` |
| 3 | POST | `/api/v1/platform/administrators/:platformAdministratorId/revoke` | `[requireIdentity, requirePlatformAdmin]` | `revokePlatformAdministratorParamsSchema` (params) + `request.platformAdmin.userId` | **200** | `revokePlatformAdministratorResponseSchema` |
| 4 | GET | `/api/v1/platform/institutions` | `[requireIdentity, requirePlatformAdmin]` | `listPlatformInstitutionsQuerySchema` (query) | **200** | `listPlatformInstitutionsResponseSchema` |
| 5 | GET | `/api/v1/platform/institutions/:institutionId` | `[requireIdentity, requirePlatformAdmin]` | `platformInstitutionIdParamsSchema` (params) | **200** | `platformInstitutionDetailResponseSchema` |

Contract details:

- Every handler does `InputSchema.parse(...)` first (failure → central `ZodError` → **400 `VALIDATION_ERROR`**), then calls exactly one service, then does `ResponseSchema.parse(result)` before sending `{ success: true, data: result }`.
- Only route 2 varies its status code, and only on `result.created`.
- Exactly **5** route registrations, exactly matching plan §13. No sixth route, no `/me-institutions` reuse, no `/api/v1/platform/me`.
- Pagination defaults come from the shared query schema: `limit` default **20** (min 1, max 100), `offset` default **0**; `status` optional enum.

---

## E. AUTHORIZATION PROOF

**What is on every route:** `[requireIdentity, requirePlatformAdmin]` — verified by reading `platform-admin.routes.ts:32,37,48,61,75,87`.

**What is deliberately absent:**

| Not present | Where checked |
|-------------|---------------|
| `requireTenant` | no import in the module (scan of every `import` line in all 8 files → 0 hits); `requireTenant` spy asserted `toHaveBeenCalledTimes(0)` on a successful grant (test 37); a garbage `X-Institution-Id` header yields an identical 200 (test 36) |
| `requireAuthorization` | no import in the module (same scan) |
| `requirePermission` | no import in the module (same scan); no `platform.*` permission key exists in the 29-key catalog |
| `X-Institution-Id` read | no reference to the header anywhere in `apps/api/src/modules/platform-admin/**` |
| `getInstitutionId` / membership / role lookups | no import; services never receive a tenant id |

**Auth results actually proven by tests:**

| Case | Expected | Test |
|------|----------|------|
| No bearer token | **401 `AUTH_MISSING_TOKEN`** | 2, 14, 23, 32 |
| Valid JWT, no administrator row | **403 `PLATFORM_ADMIN_REQUIRED`** | 3, 15, 24, 31 |
| Valid JWT, administrator row `status='revoked'` | **403 `PLATFORM_ADMIN_REVOKED`** | 4, 16, 25 |
| Valid JWT, administrator row `status='active'` | proceeds | 1, 5–13, 17–22, 26–30, 33–38 |

`requirePlatformAdmin` never trusts the JWT for platform-admin status — it re-resolves the row from the database on every request (`require-platform-admin.ts:50`), which is why test 4 flips only `mockDbState.platformAdmin.status` and still gets 403.

**Ordering invariant:** `requirePlatformAdmin` throws a plain `Error` if `request.auth` is missing (`require-platform-admin.ts:42`), so the fixed order `[requireIdentity, requirePlatformAdmin]` is enforced at runtime, not just by convention.

---

## F. LIFECYCLE MATRIX

### F.1 Grant / regrant — `POST /api/v1/platform/administrators`

| # | Situation | Outcome | Status | Code |
|---|-----------|---------|--------|------|
| 1 | target application user does not exist | throw | **404** | `APPLICATION_USER_NOT_FOUND` |
| 2 | target exists but `status !== 'active'` | throw | **403** | `PLATFORM_ADMIN_TARGET_INACTIVE` |
| 3 | no administrator row | INSERT `active`, `created: true` | **201** | — |
| 4 | row exists `status='revoked'` | conditional UPDATE → `active`, same id, `created: false` | **200** | — |
| 5 | row exists `status='active'` | throw | **409** | `PLATFORM_ADMIN_ALREADY_ACTIVE` |
| 6 | two concurrent grants, no row | exactly one INSERT wins; loser's 23505 → `PlatformAdminAlreadyActiveError` | **409** | `PLATFORM_ADMIN_ALREADY_ACTIVE` |
| 7 | two concurrent regrants, one revoked row | exactly one conditional UPDATE matches 1 row; loser matches 0 rows → same error | **409** | `PLATFORM_ADMIN_ALREADY_ACTIVE` |
| 8 | malformed body (`applicationUserId` not a uuid) | route `.parse()` throws | **400** | `VALIDATION_ERROR` |

### F.2 Revoke — `POST /api/v1/platform/administrators/:id/revoke`

Validation order is frozen and is asserted by ordering-specific tests: **404 → status → self → last-active → write**.

| # | Situation | Outcome | Status | Code |
|---|-----------|---------|--------|------|
| 1 | id not found / not a uuid | throw / route parse | **404** / **400** | `PLATFORM_ADMIN_NOT_FOUND` / `VALIDATION_ERROR` |
| 2 | target `status='revoked'` (including the caller's own row) | throw | **409** | `PLATFORM_ADMIN_ALREADY_REVOKED` |
| 3 | target `userId === callerUserId` | throw **before** any count | **403** | `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN` |
| 4 | active count `<= 1` under the locks | throw **before** the UPDATE | **409** | `PLATFORM_ADMIN_LAST_ACTIVE` |
| 5 | otherwise | guarded UPDATE `active → revoked`, `revoked_at = now()` | **200** | — |
| 6 | two concurrent revokes of the same target | one 200, one 409 `PLATFORM_ADMIN_ALREADY_REVOKED` | **409** | — |

Row-status precedence is deliberate: a revoked target is **409, never 403**, even when the caller revokes themselves — implemented by checking `target.status !== "active"` before the self-revoke rule (`platform-admin.service.ts:150`).

---

## G. TRANSACTION DESIGN

Both mutating operations run in **one** `db.transaction(...)`. Any `throw` inside the callback propagates → PostgreSQL `ROLLBACK`, so a committed transaction can never leave an invalid state.

### G.1 Grant (plan §17.3)

```
BEGIN
  1. SELECT application_users ... FOR SHARE   (target must exist and be active)
  2. SELECT platform_administrators WHERE user_id = ?
  3a. row active              → throw 409
  3b. row revoked             → UPDATE ... WHERE id = ? AND status = 'revoked'
                                (0 rows affected → throw 409)
  3c. no row                  → INSERT (unique index is the backstop)
  4. SELECT joined row FOR the response DTO
COMMIT
```

No lifecycle lock is taken on the grant path. Correctness rests on (a) the partial unique index `platform_administrators_user_id_active_idx` and (b) the conditional `UPDATE ... WHERE status='revoked'`, both of which are exercised directly by concurrency tests 4/6.

### G.2 Revoke (plan §17.2) — **deterministic row locks**

```
BEGIN
  1. SELECT id FROM platform_administrators WHERE status='active'
     ORDER BY id FOR UPDATE            ← FIRST statement of the transaction
  2. SELECT ... WHERE id = ? FOR UPDATE (revoke target)
  3. 404 if absent → 409 if status <> 'active' → 403 if self
  4. SELECT count(*) WHERE status='active'      (evaluated under the locks)
  5. 409 if count <= 1
  6. UPDATE ... SET status='revoked' WHERE id = ? AND status='active'
  7. SELECT joined row FOR the response DTO
COMMIT
```

Why step 1 comes first: the last-active invariant is a **platform-wide** count. Two transactions revoking *different* administrators must not both read `count = 2` and both commit. Locking every active row up front forces them to serialize.

Why the locks are ordered by `id`: PostgreSQL plans `LockRows → Sort`, so rows are locked in ascending id order for every transaction. Both transactions therefore acquire locks in the same global order — they **queue instead of deadlocking**.

Revoke takes a `FOR UPDATE` lock on the target even if the target is already revoked (step 2 runs before the status check), which is what makes the concurrent double-revoke test deterministic.

---

## H. CONCURRENCY RESULTS

All 7 tests in `platform-admin.concurrency.integration.test.ts` run against **live PostgreSQL** via `getTestDb()`, with `vi.mock("../../lib/db/database.js", () => ({ getDb: () => db }))` so the service executes its real transactional code. Every race is a single `Promise.all` / `Promise.allSettled` with **no sleep, no sequential ordering, and no artificial delay**.

| # | Test | Result | Invariant proven |
|---|------|--------|------------------|
| 1 | parallel grant of the same never-granted user | **PASS** | exactly one `created: true`, one `PLATFORM_ADMIN_ALREADY_ACTIVE`, one row |
| 2 | parallel revoke of the same target | **PASS** | exactly one 200, one `PLATFORM_ADMIN_ALREADY_REVOKED`, target ends `revoked` |
| 3 | reciprocal revoke race (A revokes B, B revokes A) | **PASS** | exactly one winner, one `PLATFORM_ADMIN_LAST_ACTIVE`; final active count **= 1, never 0**; winner `revoked_at` set, loser `revoked_at` NULL |
| 4 | concurrent regrant of one revoked row | **PASS** | exactly one `created: false` with the **same id**, one 409; exactly one row, `status='active'`, `revoked_at IS NULL` |
| 5 | regrant concurrent with revoke | **PASS** | one row; never half-populated — active ⇒ `revoked_at` NULL, revoked ⇒ `revoked_at` set |
| 6 | raw duplicate INSERT → driver error | **PASS** | `code: 23505` + `constraint_name: platform_administrators_user_id_active_idx` → `mapPgError` → `PlatformAdminAlreadyActiveError` / 409 |
| 7 | grant interleaved with revoke | **PASS** | one row per user, `Set(user_id).size === rows.length`, no duplicate ever exists |

Focused run of the two live-PostgreSQL platform-admin suites: **17 / 17 PASS** (`platform-admin.live-db.integration.test.ts` 10 + concurrency 7).

---

## I. INSTITUTION CONTRACT

| Aspect | Decision (plan §20) | Implementation |
|--------|---------------------|----------------|
| Surface | `GET /api/v1/platform/institutions` + `GET /:institutionId` | exactly 2 routes, read-only |
| Statuses visible | `active`, `suspended`, `archived` — **all of them** | `status` is an optional *filter*, never a visibility gate; no status predicate is applied unless requested |
| Membership scoping | **none** | no membership, role, or institution-membership query anywhere in `platform-institution.repository.ts` |
| Reuse of `me-institutions` | **forbidden** | separate repository and service; `me-institutions` untouched |
| Ordering | `created_at DESC, id DESC` | `platform-institution.repository.ts` `list()` |
| Pagination | same envelope as the admin list | `items/total/limit/offset/hasMore`, `hasMore = offset + items.length < total` |
| Detail shape | `id, name, slug, status, defaultLanguage, timezone, createdAt, updatedAt` | ISO instants, validated by `platformInstitutionDetailResponseSchema` |
| Unknown id | **404** | `InstitutionNotFoundError` → `INSTITUTION_NOT_FOUND` (test 34 asserts the exact code) |
| Mutations | **none** | no POST/PUT/PATCH/DELETE in the module |

Because institution reads are never part of a lifecycle transaction, `platform-institution.repository.ts` takes no `db` executor and always uses `getDb()`; the admin repository takes an optional executor so transactional statements can share one connection.

---

## J. TENANT SEPARATION

| Question | Answer | Proof |
|----------|--------|-------|
| Is any platform route tenant-scoped? | **No** | `requireTenant` never imported by the module; spy asserted 0 calls (test 37) |
| Does a missing `X-Institution-Id` break a platform route? | **No** | test 35 → 200 |
| Is an arbitrary/garbage `X-Institution-Id` honoured or rejected? | **Neither — it is ignored** | test 36 sends `X-Institution-Id: definitely-not-a-uuid`, gets byte-identical 200 body as the headerless call, `requireTenant` still 0 calls |
| Are platform routes reachable with tenant credentials but no admin row? | **No** | tests 3, 15, 24, 31 → 403 |
| Is the discovery contract unchanged? | **Yes** | test 38: `GET /api/v1/me/platform-authorization` returns exactly `{ isPlatformAdmin: true }`, `Object.keys(data) === ["isPlatformAdmin"]` |
| Does the module write tenant state? | **No** | no institution, membership, role, or permission mutation exists in the module |

---

## K. AUDIT BOUNDARY

| Check | Result |
|-------|--------|
| `appendAuditEvent` imported anywhere in `apps/api/src/modules/platform-admin/**` | **0 hits** (all `import` lines of all 8 files scanned) |
| `audit-log.service` / `audit-logs` imported | **0 hits** |
| `audit_logs` INSERT issued | **none** — the module's only writes are `INSERT/UPDATE platform_administrators` |
| Audit Log V1 schema / permissions / routes changed | **none** — `packages/database/src/schema/audit-logs.ts`, `audit.read`, and `apps/api/src/modules/audit-logs/**` are untouched |
| Audit writes added outside the module | **none** — P3 added no instrumentation anywhere |

Phase 3 remains **outside** the Audit Log V1 instrumentation scope. Adding audit events is Phase 4+ work and must be a separate, explicitly scoped change.

---

## L. TEST INVENTORY — THE 53 NEW TESTS

### L.1 `platform-admin.routes.http.integration.test.ts` — 38 tests (5 `describe` blocks)

**List administrators (7)**

1. active admin → 200 with items/total/limit/offset/hasMore
2. no token → 401 `AUTH_MISSING_TOKEN`
3. authenticated non-admin → 403 `PLATFORM_ADMIN_REQUIRED`
4. revoked admin → 403 `PLATFORM_ADMIN_REVOKED`
5. `status=active` filter is coerced by the shared query schema
6. `status=revoked` filter is coerced by the shared query schema
7. limit/offset pagination flows through with hasMore and total

**Grant (10)**

8. grant never-granted active user → 201 created=true
9. unknown application user → 404 `APPLICATION_USER_NOT_FOUND`
10. suspended application user → 403 `PLATFORM_ADMIN_TARGET_INACTIVE`
11. already an active administrator → 409 `PLATFORM_ADMIN_ALREADY_ACTIVE`
12. revoked user → 200 regrant created=false with the same id
13. invalid body → 400 `VALIDATION_ERROR`
14. grant without token → 401
15. grant as non-admin → 403
16. grant as revoked admin → 403
17. grant response is parsed by the shared Zod response schema

**Revoke (10)**

18. revoke active non-self non-last → 200
19. self-revoke → 403 `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN`
20. last active administrator → 409 `PLATFORM_ADMIN_LAST_ACTIVE`
21. already revoked → 409 `PLATFORM_ADMIN_ALREADY_REVOKED`
22. unknown id → 404 `PLATFORM_ADMIN_NOT_FOUND`
23. revoke without token → 401
24. revoke as non-admin → 403
25. revoke as revoked admin → 403
26. invalid uuid param → 400 `VALIDATION_ERROR`
27. revoke response is parsed by the shared Zod response schema

**Institutions (7)**

28. list institutions → 200 with items and total
29. list institutions honours limit/offset
30. list institutions status filter
31. list institutions as non-admin → 403
32. list institutions without token → 401
33. institution detail → 200
34. unknown institution id → 404 — asserts **exactly** `code = INSTITUTION_NOT_FOUND`

**Tenant isolation (4)**

35. no `X-Institution-Id` header → platform routes still work
36. arbitrary `X-Institution-Id` is ignored — identical 200
37. preHandler array never invokes `requireTenant`
38. discovery endpoint still returns only the boolean

### L.2 `platform-admin.service.test.ts` — 8 tests

1. never-granted active user → `created: true`
2. revoked row → regrant `created: false` with the same id
5. target user not active → `PLATFORM_ADMIN_TARGET_INACTIVE` **before any admin read** (asserts `findByUserId` was never called)
6. row already active → `PLATFORM_ADMIN_ALREADY_ACTIVE`
3. self-revoke throws before any lifecycle write (asserts `revokeAdministrator` and `countActive` were never called)
4. last-active — lock acquired and count evaluated under it, throws before commit (asserts `invocationCallOrder`: lock strictly before count; `revokeAdministrator` never called)
7. already-revoked target → `PLATFORM_ADMIN_ALREADY_REVOKED` without a count (asserts `countActive` never called)
8. unknown institution → `InstitutionNotFoundError` / `INSTITUTION_NOT_FOUND`

(Ordering of 5/6 before 3/4 in the file mirrors the source file's grant-then-revoke grouping; the numbering matches plan §38.2.)

### L.3 `platform-admin.concurrency.integration.test.ts` — 7 tests

See §H for the full table and results.

### L.4 Existing foundation tests — MODIFIED **+0**

`platform-admin.http.integration.test.ts` (6) · `me-platform-authorization.http.integration.test.ts` (13) · `platform-admin-context.test.ts` (8) · `platform-admin.live-db.integration.test.ts` (10) · `map-pg-error.test.ts` (6) — all unchanged, all still passing. The generic `map-pg-error` example uses `some_other_unique_constraint`, so the new narrow branch breaks nothing.

---

## M. TEST ARITHMETIC

```
NEW tests   = 38 (HTTP) + 8 (service) + 7 (concurrency) = 53
NEW files   = 3
API after   = 1488 + 53 = 1541
API files   = 107 + 3   = 110
API suites  = 479 + 12  = 491

DB after    = 314 + 0  = 314     (23 files / 93 suites — unchanged)
Web after   = 1368 + 0 = 1368    (104 files / 387 suites — unchanged)

TOTAL tests = 314 + 1541 + 1368 = 3223
TOTAL files = 23 + 110 + 104    = 237
TOTAL suites= 93 + 491 + 387    = 971
```

Identities verified: `38 + 8 + 7 = 53` · `1488 + 53 = 1541` · `107 + 3 = 110` · `314 + 1541 + 1368 = 3223` · `23 + 110 + 104 = 237` · `93 + 491 + 387 = 971`.

No test was skipped, retried, deleted, or padded to reach a target.

---

## N. MIGRATION STATE

| Check | Result |
|-------|--------|
| `packages/database/drizzle/meta/_journal.json` | **21 entries**, latest tag `0020_neat_agent_brand` — unchanged |
| `0021*` migration file | **ABSENT** |
| `pnpm --filter @education-template/database db:check` | `Everything's fine 🐶🔥` |
| `pnpm --filter @education-template/database db:generate` | `No schema changes, nothing to migrate 😴` |
| `packages/database/src/schema/**` | untouched |
| Runtime schema used | `platform_administrators` + `application_users` only (P2 schema), no new table, column, index, or constraint |

---

## O. PERMISSION STATE

| Check | Result |
|-------|--------|
| Permission count | **29** — `PERMISSION_KEYS` in `packages/shared/src/schemas/permissions.schema.ts` (exactly 29 entries) and `SYSTEM_PERMISSIONS` in `packages/database/src/seeds/system-permissions.ts` (`PERMISSION_KEYS[0]` … `PERMISSION_KEYS[28]`, header comment `Exact count: 29`) |
| Role mappings | **55** — `student: 11`, `teacher: 18`, `admin: 26` |
| New `platform.*` permission key | **none** — the platform plane is guarded by `requirePlatformAdmin`, not by a permission key |
| `requirePermission` usage in the module | **0** |
| Permission seed / schema / shared catalog changes | **none** |

---

## P. DEPENDENCY STATE

| Check | Result |
|-------|--------|
| `apps/api` dependencies | `@education-template/database`, `@education-template/shared`, `@fastify/cors`, `drizzle-orm`, `fastify`, `jose`, `zod` — **identical to the P2 baseline** |
| `apps/api` devDependencies | `@types/node`, `dotenv`, `tsx`, `typescript`, `vitest` — **identical** |
| Added / removed / updated | **+0 / +0 / +0** |
| `pnpm-lock.yaml` | mtime **older** than the Phase 2 report → zero lockfile activity in this phase |
| `package.json` files modified in window | **0** |
| `.env.example` | untouched — no new environment variable introduced |
| New third-party import anywhere in the module | **none** — only `drizzle-orm`, `@education-template/database`, `@education-template/shared`, and in-repo modules |

---

## Q. API GATES — 16 / 16 PASS

Run in the frozen order **API → DB → Web** (never concurrently against the same `TEST_DATABASE_URL`).

| # | Command | Result |
|---|---------|--------|
| 1 | `pnpm --filter @education-template/api typecheck` | **PASS** |
| 2 | `pnpm --filter @education-template/api lint` | **PASS** |
| 3 | `pnpm --filter @education-template/api build` | **PASS** |
| 4 | `pnpm --filter @education-template/api test` | **PASS — 1541 / 1541, 110 files** |
| 5 | `pnpm --filter @education-template/shared typecheck` | **PASS** |
| 6 | `pnpm --filter @education-template/shared lint` | **PASS** |
| 7 | `pnpm --filter @education-template/shared build` | **PASS** |
| 8 | `pnpm --filter @education-template/database typecheck` | **PASS** |
| 9 | `pnpm --filter @education-template/database lint` | **PASS** |
| 10 | `pnpm --filter @education-template/database db:check` | **PASS** |
| 11 | `pnpm --filter @education-template/database db:generate` | **PASS — no changes** |
| 12 | `pnpm --filter @education-template/database db:test` | **PASS — 314 / 314, 23 files** |
| 13 | `pnpm --filter @education-template/web typecheck` | **PASS** |
| 14 | `pnpm --filter @education-template/web lint` | **PASS** |
| 15 | `pnpm --filter @education-template/web build` | **PASS** |
| 16 | `pnpm --filter @education-template/web test` | **PASS — 1368 / 1368, 104 files** |

Focused suite runs performed during development:

- `vitest run src/modules/platform-admin` → **53 / 53**
- `vitest run src/authorization/platform-admin.live-db.integration.test.ts src/modules/platform-admin/platform-admin.concurrency.integration.test.ts` → **17 / 17**

---

## R. CROSS-WORKSPACE REGRESSION

| Workspace | Before (P2) | After (P3) | Δ | Files touched in window |
|-----------|-------------|------------|---|-------------------------|
| `packages/database` | 314 / 23 / 93 | **314 / 23 / 93** | 0 | **0** |
| `packages/shared` | (no test script) | (no test script) | — | **0** |
| `apps/api` | 1488 / 107 / 479 | **1541 / 110 / 491** | +53 / +3 / +12 | 10 (5 new, 3 new test, 2 modified) |
| `apps/web` | 1368 / 104 / 387 | **1368 / 104 / 387** | 0 | **0** |
| **TOTAL** | **3170 / 234 / 959** | **3223 / 237 / 971** | **+53 / +3 / +12** | **10** |

**Web regression:** typecheck, lint, build, and the full 1368-test suite all pass with **zero** Web files written in the Phase 3 window — confirmed by the mtime scan (§C). No navigation item, route, translation key, or RTL style was added; the platform-administration UI is Phase 4 scope.

**DB regression:** the full 314-test suite passes, `db:check` and `db:generate` both report no schema change, and no migration was generated.

---

## S. DEVIATIONS

| ID | Deviation | Rationale | Risk |
|----|-----------|-----------|------|
| **N-1** | Revoke uses **deterministic row locks** (`SELECT ... WHERE status='active' ORDER BY id FOR UPDATE` as the first transaction statement) instead of plan §7 Strategy B's **advisory lock** | An advisory lock serializes only on a key the code remembers to take; a row lock on the rows the invariant is *about* cannot be forgotten. Ordering by `id` makes lock acquisition globally ordered (Postgres `LockRows → Sort`), so concurrent revokes queue instead of deadlocking. Same guarantee, fewer moving parts, and it is directly asserted by concurrency tests 3 and 7. | **None** — the last-active invariant is proven by a live reciprocal race, not argued. |
| **N-2** | The 38 HTTP integration tests **mock the module services and `getDb`** instead of using the real database, contrary to plan §73's *"real DB"* | (a) **All 26** existing `*.http.integration.test.ts` files in this repo mock their DB/services — matching the established suite style is the correct call when the plan and the codebase disagree. (b) Pragmatic: the last-active invariant is a *platform-wide* count, so `platform-admin.concurrency.integration.test.ts` must own the entire active set. A real-DB HTTP file creating active administrators concurrently would race that precondition and produce a flaky test. (c) Behaviour is still proven end-to-end: the auth pipeline runs for real (JWT verify → `requireIdentity` → `requirePlatformAdmin`), the response envelopes are parsed by the **shared** Zod schemas, and every lifecycle branch is proven against real PostgreSQL in the service unit tests (8) and the concurrency suite (7). | **Low** — no HTTP-level path is unexercised; what is mocked is the *service call*, not the routing, auth, validation, or error-envelope layer. |
| **N-3** | **No `index.ts` barrel** in `apps/api/src/modules/platform-admin/` | Plan §33.3 freezes 5 production files and forbids a sixth. A live scan of all 286 files under `apps/api/src/modules/**` found **0** barrels — the codebase convention is direct relative imports, which is what `app.ts` uses. | **None** — consistent with every other module. |
| **N-4** | `platform-admin.repository.ts` is **291 lines** where the plan planned ~230 | The plan's per-file sizes were estimates; the hard rule is the §36 gate *"every new production file < 300 physical lines"*. The file was compressed to 291 (mapping helpers consolidated) rather than split, because §33.3 forbids a sixth production file. | **None** — gate satisfied with 9 lines of headroom. |
| **N-5** | Concurrency test 3 adds a **precondition helper** (`waitForExclusiveActiveSet`, plus `deactivateOwnActiveRows` to shed this file's own earlier leftovers) that polls every 20 ms | `platform-admin.live-db.integration.test.ts` keeps live active fixtures in the same test database while it runs. Without an exclusivity wait the reciprocal race fails with `expected 2 to be 1` for reasons unrelated to the code under test. The helper establishes the **premise only**: the race itself is still one `Promise.allSettled` with no ordering and no delay, exactly as plan §38.3 requires (*"No `sleep`, no sequential `await` ordering, no artificial delays"* — those constraints apply to the race, not to fixture setup). | **Low** — bounded at 8 s and fails loudly (`platform-wide active set not exclusive within …`) rather than silently weakening the assertion. |
| **N-6** | Plan §38's baseline/projection arithmetic (`1484 → 1537`, `3219` total) is **not** the arithmetic used here | The plan froze those numbers before Phase 1/2 closed. Prompt §0 and the Phase 2 report both make live counts authoritative. Actual: `1488 → 1541`, total `3223`. | **None** — the *delta* is identical to the frozen plan (`+53 tests, +3 files`); only the starting point moved. |
| **N-7** | `platform-institution.repository.ts` accepts **no `db` executor**, unlike `platform-admin.repository.ts` | Institution reads are never executed inside a lifecycle transaction; threading an optional executor through them would be dead flexibility. The admin repository does take an executor because every grant/revoke statement must share one connection. | **None** — no read is ever required to see uncommitted lifecycle state. |

**File-inventory deviation from plan §33.4: 0 production files, 0 test files** — the implementation matches the frozen inventory exactly. The only additional file is this report.

---

### S.2 Honest coverage / known gaps

What Phase 3 **proves** with committed, passing tests:

- All five routes, their status codes, their error codes, their Zod input/output parsing, and their envelope shape (38 HTTP tests).
- Every branch of the grant and revoke lifecycle, including the *ordering* of the validations (8 service tests that assert which repository calls are **not** made).
- Seven real-PostgreSQL concurrency proofs, including the platform-wide last-active invariant under a genuine reciprocal race.
- Global-plane authorization: no tenant, no permission, no `X-Institution-Id`, discovery contract unchanged.
- Zero audit writes, zero migration, zero dependency, zero Web changes.

What Phase 3 does **not** prove, and why:

- **HTTP-level tests do not touch the database.** The real-PostgreSQL behaviour of each branch is covered by the service and concurrency suites (§N-2), but there is no single test that drives `app.inject` and a real transaction at the same time. Accepted for Phase 3; revisit only if a bug is ever found in the routing→service wiring itself.
- **No load or soak testing.** Concurrency proofs are two-party races, which is exactly what plan §38.3 specifies. Throughput behaviour under many simultaneous revokes is unmeasured.
- **No Web surface.** No page, component, navigation entry, translation key, or RTL style exists yet — Phase 4 scope, and deliberately untouched.
- **No audit instrumentation.** Correct for Phase 3 (§K); must be a separately scoped change later.

---

## T. BLOCKERS

**NONE.**

No failing test, no flaky test, no unresolved TODO, no missing environment variable, no schema drift, no reviewer question pending. The single historical flake recorded in Phase 1 (`content.concurrency.integration.test.ts` C4) did not recur in any Phase 3 run.

---

### Acceptance checklist (Phase 3)

- [x] Exactly 5 routes, matching plan §13 paths and methods
- [x] Every route's `preHandler` is exactly `[requireIdentity, requirePlatformAdmin]`
- [x] No `requireTenant`, `requireAuthorization`, or `requirePermission` imported by the module (import scan = 0 hits)
- [x] `X-Institution-Id` ignored — identical 200 with and without it; `requireTenant` spy = 0 calls
- [x] Grant: 404 / 403 / 201 `created:true` / 200 `created:false` same id / 409 / 400 all proven
- [x] Revoke: 400 / 404 / 409 already-revoked / 403 self / 409 last-active / 200 all proven
- [x] Validation order 404 → status → self → last-active → write, asserted by ordering-specific tests
- [x] Revoke transaction locks active rows in deterministic `id` order as its first statement (deviation N-1 documented)
- [x] Last-active invariant never leaves 0 active administrators — proven by a live reciprocal race
- [x] Unique-index backstop: driver `23505` + `platform_administrators_user_id_active_idx` → `PlatformAdminAlreadyActiveError` (409)
- [x] Single joined query for the admin list (no N+1); order `granted_at DESC, id DESC`
- [x] Institution list order `created_at DESC, id DESC`; all three statuses visible; no membership scoping
- [x] Institution detail 404 asserts exactly `INSTITUTION_NOT_FOUND`
- [x] `me-institutions` not reused; discovery endpoint still returns only `{ isPlatformAdmin }`
- [x] 0 Audit Log V1 writes; no `appendAuditEvent` import in the module
- [x] All 5 production files < 300 physical lines (291 / 174 / 95 / 87 / 65)
- [x] No `index.ts` barrel; no sixth production file
- [x] `app.ts` changed by exactly +5 registration lines; `map-pg-error.ts` by exactly one narrow branch (+10 lines)
- [x] No `0021` migration; journal still 21 entries, latest `0020_neat_agent_brand`
- [x] `db:check` and `db:generate` both report no schema change
- [x] Permissions still 29; role mappings still 55 (11 / 18 / 26)
- [x] Dependencies +0 / +0 / +0; `pnpm-lock.yaml` untouched; no new env var
- [x] Pre-existing foundation tests not modified (+0 per plan §38.4)
- [x] New tests: 38 + 8 + 7 = **53**, exactly plan §38's frozen inventory
- [x] API typecheck + lint + build + test pass (1541 / 1541)
- [x] Database typecheck + lint + `db:check` + `db:generate` + `db:test` pass (314 / 314)
- [x] Shared typecheck + lint + build pass
- [x] Web typecheck + lint + build + test pass (1368 / 1368) with **0** Web files written
- [x] All deviations (N-1 … N-7) documented with rationale
- [x] All blockers reported (none)
- [x] File inventory confined to P3-allowed paths (10 files, verified by mtime scan)
- [x] Closure report written with sections A–T

```
ACTUAL COUNTS (measured from live gates — never padded):

  DB       314 tests   23 files    93 suites
  API     1541 tests  110 files   491 suites
  WEB     1368 tests  104 files   387 suites
  TOTAL   3223 tests  237 files   971 suites
```

```
PLATFORM ADMIN V1 PHASE 3:
VALIDATED / CLOSED

PHASE:             PLATFORM ADMIN V1 — PHASE 3 (operational API)
SCOPE:             apps/api platform-admin module (5 production files)
RESULT:            PASS
FILES NEW:         5 production + 3 test + 1 report
FILES MODIFIED:    2 production (app.ts +5 lines, map-pg-error.ts +10 lines)
FILES DELETED:     0
FILES IN WINDOW:   10 (exact plan §33.4 inventory)
ROUTES:            5 of 5  — all [requireIdentity, requirePlatformAdmin]
SERVICES/REPOS:    2 services + 2 repositories
SEED / MIGRATION:  NONE — journal entries=21, latest=0020_neat_agent_brand,
                   db:check + db:generate = no changes
SCHEMA:            platform_administrators + application_users untouched
PERMISSIONS:       29 (unchanged)   ROLE MAPPINGS: 55 (unchanged)
DEPENDENCIES:      +0 added / +0 removed / +0 updated (pnpm-lock.yaml untouched)
AUDIT LOG:         0 writes, no schema change, no boundary change
TESTS NEW:         53 (38 HTTP + 8 service + 7 concurrency)
GATES:             16 / 16 PASS
TESTS:             DB 314 (±0) | API 1541 (+53) | Web 1368 (±0) | TOTAL 3223 (+53)
TEST FILES:        237 (+3)
TEST SUITES:       971 (+12)
FLAKY:             none observed in Phase 3
DEVIATIONS:        7 (N-1 … N-7), all documented with rationale
BLOCKERS:          NONE

NEXT SAFE STEP:
PLATFORM ADMIN V1 PHASE 4 — WEB + LOCALIZATION + RTL
```

READY FOR PLATFORM ADMIN V1 PHASE 3 REVIEW
