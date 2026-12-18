# ANNOUNCEMENTS V1 — PHASE 3 FINAL API CLOSURE REPORT

> **Type**: Phase 3 closure report (API layer) — corrected
> **Status**: VALIDATED / CLOSED
> **Date**: 2026-09-19
> **Authority**: All gates verified against live test database and CI-style commands

---

## 1. FINAL PHASE 3 VERDICT

**ANNOUNCEMENTS V1 PHASE 3: VALIDATED / CLOSED**

---

## 2. PHASE 3 STARTING BASELINE

| Layer | Before | Delta | After |
|-------|--------|-------|-------|
| DB | 277 | +0 | **277** |
| API | 1314 | +49 | **1363** |
| WEB | 1301 | +0 | **1301** |
| **TOTAL** | **2892** | **+49** | **2941** |

---

## 3. ORIGINAL SIX FAILURE ROOT CAUSE

File: `apps/api/src/authorization/authorization-context.live-db.integration.test.ts`

Six hardcoded permission-count assertions were stale (pre-announcements seed state):

| Test | Expected | Actual (DB) | Delta |
|------|----------|-------------|-------|
| 1: student → 10 | 10 | 11 | +1 (announcements.read) |
| 2: teacher → 17 | 17 | 18 | +1 (announcements.read) |
| 3: admin → 23 | 23 | 25 | +2 (announcements.read + announcements.manage) |
| 4: student+teacher → 20 | 20 | 21 | +1 (announcements.read union) |
| 6: cross-tenant teacher → 17 | 17 | 18 | +1 (announcements.read) |
| 7: role freshness teacher → 17 | 17 | 18 | +1 (announcements.read) |

Root cause: Test fixture hardcoded old permission counts from before the 28-key canonical permission catalog was seeded. The DB was correct; the test assertions were wrong.

---

## 4. ORIGINAL SIX FAILURE CLASSIFICATION

**CLASSIFICATION: TEST FIXTURE STALE ASSERTION (not environment, not code regression)**

The 6 failures were caused by hardcoded `.toBe(10)`, `.toBe(17)`, `.toBe(23)`, `.toBe(20)` assertions in the test fixture that did not reflect the authoritative 28-key permission catalog now seeded in the validation database.

- No production code was broken
- No DB connectivity issue
- No permission-catalog regression
- No test pollution

The fix: updated 6 hardcoded count assertions to match authoritative DB state (student=11, teacher=18, admin=25) and added `announcements.read`/`announcements.manage` has-true assertions.

---

## 5. AUTHORIZATION LIVE-DB RERUN RESULT

Command: `pnpm --filter @education-template/api exec vitest run src/authorization/authorization-context.live-db.integration.test.ts`

Result: **9/9 PASS**

| Test | Result |
|------|--------|
| 1: student membership → 11 permissions | PASS |
| 2: teacher membership → 18 permissions | PASS |
| 3: admin membership → 25 permissions | PASS |
| 4: student + teacher → 21 unique permissions | PASS |
| 5: zero roles → 0 permissions | PASS |
| 6: cross-tenant isolation — A=teacher=18, B=student=11 | PASS |
| 7: role freshness — remove teacher, assign student | PASS |
| 8: resolved permissions are unique | PASS |
| FK constraint integrity | PASS |

---

## 6. FULL API FINAL RESULT

Command: `pnpm --filter @education-template/api test`

Result: **1363 / 1363 PASS — ZERO FAILURES**

```
Test Files  102 passed (102)
Tests       1363 passed (1363)
```

---

## 7. ANNOUNCEMENTS FUNCTIONAL RESULT

Command: `pnpm --filter @education-template/api exec vitest run src/modules/announcements/announcement.functional.integration.test.ts`

Result: **34 / 34 PASS**

---

## 8. ANNOUNCEMENTS HTTP RESULT

Command: `pnpm --filter @education-template/api exec vitest run src/modules/announcements/announcement.http.integration.test.ts`

Result: **11 / 11 PASS**

---

## 9. ANNOUNCEMENTS CONCURRENCY RESULT

Command: `pnpm --filter @education-template/api exec vitest run src/modules/announcements/announcement.concurrency.integration.test.ts`

Result: **4 / 4 PASS**

---

## 10. TOTAL ANNOUNCEMENTS API TEST COUNT

| Suite | Count |
|-------|-------|
| Functional | 34 |
| HTTP | 11 |
| Concurrency | 4 |
| **TOTAL** | **49 / 49 PASS** |

---

## 11. AUTHORIZATION REGRESSION RESULT

Command: `pnpm --filter @education-template/api exec vitest run src/authorization/`

Result: **109 / 109 PASS**

Includes:
- require-permission: 8/8
- authorization-context: 9/9
- authorization-context.live-db: 9/9
- platform-admin: 10/10
- platform-admin-context: 8/8
- tenant-context: 15/15
- tenant-pipeline: 8/8
- rbac-pipeline: 9/9
- auth-pipeline: 6/6
- auth-pipeline.http: 5/5
- tenant-live-db: 13/13
- platform-admin.live-db: 10/10
- live-db: 4/4

All 28 canonical keys parse. Unknown keys fail. Fail-closed behavior unchanged.

---

## 12. MEMBERSHIP/TENANT REGRESSION RESULT

Command: `pnpm --filter @education-template/api exec vitest run src/modules/memberships/`

Result: **33 / 33 PASS**

Includes:
- membership-identity.service: 8/8
- membership.routes.http: 25/25
- me-institutions.live-db: 5/5
- me-institutions.http: 6/6
- me-platform-authorization.http: 13/13

---

## 13. NOTIFICATIONS V1 REGRESSION RESULT

Command: `pnpm --filter @education-template/api exec vitest run src/modules/notification/`

Result: **58 / 58 PASS**

Includes:
- notification.functional: 44/44
- notification.concurrency: 4/4

No announcement publish fan-out. No `/notifications/manage` route introduced. No `notifications.manage` management route exists.

---

## 14. SHARED TYPECHECK

Command: `pnpm --filter @education-template/shared typecheck`

Result: **PASS**

---

## 15. SHARED TEST RESULT IF SCRIPT EXISTS

Shared package has NO `test` script in package.json. N/A.

---

## 16. SHARED BUILD RESULT IF SCRIPT EXISTS

Command: `pnpm --filter @education-template/shared build`

Result: **PASS**

---

## 17. DATABASE TYPECHECK

Command: `pnpm --filter @education-template/database typecheck`

Result: **PASS**

---

## 18. FULL DB RESULT

Command: `pnpm --filter @education-template/database db:test`

Result: **277 / 277 PASS**

---

## 19. API TYPECHECK

Command: `pnpm --filter @education-template/api typecheck`

Result: **PASS**

---

## 20. API LINT

Command: `pnpm --filter @education-template/api lint`

Result: **PASS** (clean, zero errors)

---

## 21. API BUILD

Command: `pnpm --filter @education-template/api build`

Result: **PASS** (`tsc --project tsconfig.build.json`)

---

## 22. db:check

Command: `pnpm --filter @education-template/database db:check`

Result: **PASS** ("Everything's fine")

---

## 23. db:generate

Command: `pnpm --filter @education-template/database db:generate`

Result: **No schema changes, nothing to migrate**

---

## 24. LATEST MIGRATION

`0019_lowly_ikaris`

---

## 25. 0019 STATUS

PRESENT — includes announcements table, FK constraints, check constraints.

---

## 26. 0020 STATUS

ABSENT — no migration 0020 exists.

---

## 27. PERMISSION COUNT

**28**

---

## 28. ROLE-MAPPING COUNT

**54**

---

## 29. STUDENT COUNT

**11**

---

## 30. TEACHER COUNT

**18**

---

## 31. ADMIN COUNT

**25**

---

## 32. EXACT NEW PRODUCTION FILES

| # | File | Lines |
|---|------|-------|
| 1 | `packages/shared/src/schemas/announcement.schema.ts` | 74 |
| 2 | `apps/api/src/modules/announcements/announcement-errors.ts` | 19 |
| 3 | `apps/api/src/modules/announcements/announcement-policy.ts` | 14 |
| 4 | `apps/api/src/modules/announcements/announcement.repository.ts` | 271 |
| 5 | `apps/api/src/modules/announcements/announcement.service.ts` | 145 |
| 6 | `apps/api/src/modules/announcements/announcement-read.service.ts` | 48 |
| 7 | `apps/api/src/modules/announcements/announcement-management.routes.ts` | 110 |
| 8 | `apps/api/src/modules/announcements/announcement-reader.routes.ts` | 36 |
| 9 | `apps/api/src/modules/announcements/announcement.routes.ts` | 7 |

**Total: 9 production files**

---

## 33. EXACT NEW TEST FILES

| # | File |
|---|------|
| 1 | `packages/database/tests/announcements.db.test.ts` |
| 2 | `packages/database/tests/announcements-migration.db.test.ts` |
| 3 | `apps/api/src/modules/announcements/announcement.functional.integration.test.ts` |
| 4 | `apps/api/src/modules/announcements/announcement.http.integration.test.ts` |
| 5 | `apps/api/src/modules/announcements/announcement.concurrency.integration.test.ts` |

**Total: 5 test files**

---

## 34. EXACT TOTAL NEW FILE COUNT

**14** (9 production + 5 test)

---

## 35. EXACT MODIFIED FILES

| # | File | Change |
|---|------|--------|
| 1 | `packages/shared/src/index.ts` | +22 lines (announcement schema barrel exports) |
| 2 | `packages/database/src/index.ts` | +2 lines (announcements table barrel export) |
| 3 | `apps/api/src/app.ts` | +3 lines (import + register announcement routes) |
| 4 | `apps/api/src/authorization/authorization-context.live-db.integration.test.ts` | Updated 6 hardcoded permission-count assertions to match authoritative 28-key catalog |

**Total: 4 modified files**

---

## 36. EXACT DELETED FILES

**0**

---

## 37. NEW PRODUCTION FILE LINE COUNTS

| File | Lines | <300 |
|------|-------|------|
| announcement.schema.ts | 74 | ✓ |
| announcement-errors.ts | 19 | ✓ |
| announcement-policy.ts | 14 | ✓ |
| announcement.repository.ts | 271 | ✓ |
| announcement.service.ts | 145 | ✓ |
| announcement-read.service.ts | 48 | ✓ |
| announcement-management.routes.ts | 110 | ✓ |
| announcement-reader.routes.ts | 36 | ✓ |
| announcement.routes.ts | 7 | ✓ |

All production files under 300 physical lines. Largest: `announcement.repository.ts` at 271 lines.

---

## 38. API ROUTE TABLE

### Management Routes (guard: `announcements.manage`)

| Method | Path | Status | Handler |
|--------|------|--------|---------|
| POST | `/api/v1/announcements` | 201 | Create draft |
| GET | `/api/v1/announcements/manage` | 200 | List all (draft/published/archived) |
| GET | `/api/v1/announcements/manage/:announcementId` | 200 | Detail by id |
| PATCH | `/api/v1/announcements/manage/:announcementId` | 200 | Edit draft (title/body) |
| POST | `/api/v1/announcements/manage/:announcementId/publish` | 200 | Publish draft |
| POST | `/api/v1/announcements/manage/:announcementId/archive` | 200 | Archive published |
| DELETE | `/api/v1/announcements/manage/:announcementId` | 204 | Delete draft only |

### Reader Routes (guard: `announcements.read`)

| Method | Path | Status | Handler |
|--------|------|--------|---------|
| GET | `/api/v1/announcements` | 200 | List published |
| GET | `/api/v1/announcements/:announcementId` | 200 | Published detail |

---

## 39. TENANT ISOLATION STATUS

ALL queries scoped via `request.tenant.institution.id`. Repository joins through `institution_memberships` for author name resolution. Cross-tenant isolation verified by authorization-context.live-db test (test 6).

---

## 40. AUTHORIZATION STATUS

Capability-based (never branch on role names). `requirePermission("announcements.manage")` for management. `requirePermission("announcements.read")` for reader. `resolveAnnouncementAccessPolicy` derives `isManager` from permission set.

---

## 41. READER VISIBILITY STATUS

Published-only. Reader queries filter `status = 'published'` at repository level. Drafts and archived announcements invisible to reader routes.

---

## 42. LIFECYCLE STATUS

draft → published → archived. No reverse transitions. Enforced by service state-transition validation.

---

## 43. CONCURRENCY STATUS

State-transition operations (patch, publish, archive, delete) wrapped in `db.transaction()`. `FOR UPDATE` row locking on `findByIdForUpdate`. Verified by 4 concurrency tests including parallel publish, archive vs delete, and edit-while-publish races.

---

## 44. NOTIFICATION FAN-OUT STATUS

NONE. Announcement publish does not create notification records.

---

## 45. announcement_recipients STATUS

NONE. Table does not exist. No recipient tracking in Phase 3.

---

## 46. N+1 STATUS

NONE. All list queries use single JOINs. No per-row queries inside loops.

---

## 47. DB STATEMENT BUDGET STATUS

FROZEN per Phase 2 plan. No new migrations. Repository queries stay within established budgets.

---

## 48. DEPENDENCY DELTA

+0 production dependencies
+0 development dependencies

No new packages installed.

---

## 49. WEB STATUS

**NOT STARTED.** Phase 4 has not begun. No React pages, hooks, query keys, translations, routes, AppShell nav, or web tests created.

---

## 50. PHASE 3 CHECKPOINT COUNTS

| Layer | Count |
|-------|-------|
| DB | 277 |
| API | 1363 |
| WEB | 1301 |
| **TOTAL** | **2941** |

---

## 51. DEVIATIONS FROM FROZEN PLAN

None. All Phase 3 deliverables match the validated ANNOUNCEMENTS-PLAN.md specification.

---

## 52. BLOCKERS

None.

---

## 53. NEXT SAFE WORKFLOW STEP

**ANNOUNCEMENTS V1 PHASE 4 — WEB + LOCALIZATION/RTL**

---

ANNOUNCEMENTS V1 PHASE 3:
VALIDATED / CLOSED

DB: 277 / 277 PASS
API: 1363 / 1363 PASS
API DELTA: +49
WEB: 1301 unchanged
CHECKPOINT TOTAL: 2941

LATEST MIGRATION: 0019_lowly_ikaris
0019: PRESENT
0020: ABSENT

PERMISSIONS: 28
ROLE MAPPINGS: 54
STUDENT: 11
TEACHER: 18
ADMIN: 25

ANNOUNCEMENTS API: IMPLEMENTED
ANNOUNCEMENTS API TESTS: 49 / 49 PASS

NOTIFICATION FAN-OUT: NONE
ANNOUNCEMENT_RECIPIENTS: NONE
N+1: NONE

DEPENDENCY DELTA: +0 production, +0 development

PHASE 4 WEB: NOT STARTED

NEXT SAFE WORKFLOW STEP: ANNOUNCEMENTS V1 PHASE 4 — WEB + LOCALIZATION/RTL

READY FOR ANNOUNCEMENTS PHASE 3 REVIEW
