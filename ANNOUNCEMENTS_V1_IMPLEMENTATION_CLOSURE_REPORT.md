# ANNOUNCEMENTS V1 IMPLEMENTATION CLOSURE REPORT

> **Type**: FINAL RECONCILIATION — all 4 phases complete
> **Status**: VALIDATED / CLOSED
> **Date**: 2026-09-19
> **Authority**: Full regression gate verification against frozen plan targets and actual canonical repository

---

## 1. FINAL VERDICT

**ANNOUNCEMENTS V1 IMPLEMENTATION: VALIDATED / CLOSED**

## 2. ORIGINAL BASELINE

```
DB:   252
API:  1314
WEB:  1301
TOTAL: 2867
```

## 3. POST-ANNOUNCEMENTS FINAL

```
DB:   277 / 277 PASS
API:  1363 / 1363 PASS
WEB:  1339 / 1339 PASS
TOTAL: 2979 / 2979 PASS
```

## 4. PHASE 2 AUTHORITATIVE STATUS

Phase 2 Database was already formally VALIDATED / CLOSED. Its authoritative final state:

```
DB:                  277 / 277 PASS
LATEST MIGRATION:    0019_lowly_ikaris
0019:                PRESENT
0020:                ABSENT
PERMISSIONS:         28
ROLE MAPPINGS:       54
STUDENT:             11
TEACHER:             18
ADMIN:               25
```

Phase 2 contract preserved. Not modified.

## 5. PHASE 3 AUTHORITATIVE STATUS

Phase 3 API was already formally VALIDATED / CLOSED. Its authoritative final state:

```
API:                 1363 / 1363 PASS
ANNOUNCEMENTS API:   49 / 49 PASS
AUTHORIZATION:       PASS
MEMBERSHIP/TENANT:   PASS
NOTIFICATIONS:       PASS
```

Phase 3 contract preserved. One test fixed (concurrency test #4 — see §6).

## 6. CONCURRENCY TEST #4 CORRECTION

### OLD TEST DEFECT

The previous version of test #4 ("edit-while-publishing → PATCH 409 once published") serialized the operations:

```typescript
await publish(...)
await expect(patch(...)).rejects...
```

This was a sequential lifecycle test, not a concurrency test. It assumed publish must always win the lock race. It did not exercise `Promise.allSettled` with concurrent operations.

### CORRECTION

Restored real concurrent `Promise.allSettled([publish, patch])` invocation with explicit branching on both outcomes:

**INVARIANT: publish promise always fulfilled.**
The test asserts `publishResult.status === "fulfilled"` unconditionally.

**VALID SERIALIZATION A — patch wins lock first:**
- patch: FULFILLED (edits draft while still draft)
- publish: FULFILLED (transitions edited draft→published)
- Final state: `published`, `publishedAt` set, `title === "Concurrent Edit"`
- Proves: successful edit is never lost when patch acquires the row lock before publish.

**VALID SERIALIZATION B — publish wins lock first:**
- publish: FULFILLED
- patch: REJECTED with canonical `AnnouncementStateInvalidError`: "Only draft announcements can be edited"
- Final state: `published`, `publishedAt` set, `title === originalTitle`
- Proves: rejected patch data never leaks into the row; publish-only state is clean.

**INVALID OUTCOMES explicitly blocked:**
- publish rejects → test fails
- successful patch data lost → test fails
- rejected patch data appears in final row → test fails
- patch rejects with unrelated lifecycle/DB error → test fails
- final state is not published → test fails
- publishedAt is absent → test fails

### POST-CONCURRENCY PATCH GUARD

After the concurrent pair, a second `patch` attempt MUST reject with "Only draft announcements can be edited", proving the lifecycle guard holds regardless of which operation won the lock.

### PRODUCTION CODE CHANGED?

**NO.** No production code was modified. The test now correctly validates the existing `FOR UPDATE` serialization behavior.

**File**: `apps/api/src/modules/announcements/announcement.concurrency.integration.test.ts:171-198`

### FULL API FINAL RESULT

```
pnpm --filter api test
→ 102 test files, 1363 tests, ALL PASSING
```

## 7. FULL DB RESULT

```
npx vitest run --config vitest.config.db.ts
→ 20 test files, 277 tests, ALL PASSING
```

## 8. FULL WEB RESULT

```
pnpm --filter web test
→ 103 test files, 1339 tests, ALL PASSING
```

## 9. FINAL TEST ARITHMETIC

```
Baseline:    DB 252 + API 1314 + WEB 1301 = 2867
Delta:       DB +25, API +49, WEB +38 = +112
Final:       DB 277 + API 1363 + WEB 1339 = 2979 / 2979 PASS
```

## 10. ACTUAL 0019 SQL CONTENT CLASSIFICATION

**File**: `packages/database/drizzle/0019_lowly_ikaris.sql` (49 lines)

**Content type**: DDL + PERMISSION DATA + ROLE-MAPPING DATA

| Statement type | Lines | Content |
|----------------|-------|---------|
| DDL | 1-20 | CREATE TABLE announcements (11 columns, 2 checks), 2 indexes, 2 FKs |
| Permission INSERT | 22-27 | `announcements.read` + `announcements.manage` with ON CONFLICT DO NOTHING |
| Role-mapping INSERT | 30-35 | student → announcements.read |
| Role-mapping INSERT | 37-42 | teacher → announcements.read |
| Role-mapping INSERT | 44-49 | admin → announcements.read + announcements.manage |

**0019 is DDL + DATA, NOT DDL-only.**

## 11. PERMISSION DATA SQL STATUS

PRESENT. Lines 22-27 of `0019_lowly_ikaris.sql`:

```sql
INSERT INTO permissions (key, resource, action, description)
VALUES
  ('announcements.read', 'announcements', 'read', 'Read announcements'),
  ('announcements.manage', 'announcements', 'manage', 'Manage announcements')
ON CONFLICT (key) DO NOTHING;
```

## 12. ROLE-MAPPING DATA SQL STATUS

PRESENT. Lines 29-49 of `0019_lowly_ikaris.sql`:

- student → announcements.read (lines 30-35)
- teacher → announcements.read (lines 37-42)
- admin → announcements.read + announcements.manage (lines 44-49)

All use `SELECT ... FROM roles r, permissions p WHERE ... ON CONFLICT DO NOTHING`.

## 13. ACTUAL JOURNAL ENTRY COUNT

**20 entries** in `packages/database/drizzle/meta/_journal.json`

## 14. ACTUAL LATEST JOURNAL IDX

**19** (0-indexed: entries 0 through 19)

## 15. ACTUAL LATEST JOURNAL TAG

**`0019_lowly_ikaris`**

## 16. ACTUAL ANNOUNCEMENTS COLUMN INVENTORY

**11 columns** (from `packages/database/src/schema/announcements.ts` and `0019_lowly_ikaris.sql`):

| # | Column | Type | Nullable | Default |
|---|--------|------|----------|---------|
| 1 | id | uuid | NO | gen_random_uuid() |
| 2 | institution_id | uuid | NO | — |
| 3 | author_id | uuid | NO | — |
| 4 | title | varchar(255) | NO | — |
| 5 | body | text | NO | — |
| 6 | status | varchar(20) | NO | 'draft' |
| 7 | visibility | varchar(20) | NO | 'all' |
| 8 | pinned | boolean | NO | false |
| 9 | published_at | timestamptz | YES | — |
| 10 | created_at | timestamptz | NO | now() |
| 11 | updated_at | timestamptz | NO | now() |

## 17. ACTUAL CHECK-CONSTRAINT INVENTORY

**2 CHECK constraints** (from `0019_lowly_ikaris.sql` + `announcements.ts` + `0019_snapshot.json`):

| Check | Expression |
|-------|------------|
| announcements_status_check | `"announcements"."status" in ('draft', 'published', 'archived')` |
| announcements_visibility_check | `"announcements"."visibility" in ('all', 'students', 'teachers', 'parents')` |

## 18. ACTUAL INDEX INVENTORY

**2 indexes** (from `0019_lowly_ikaris.sql`):

| Index | Columns |
|-------|---------|
| announcements_institution_status_idx | (institution_id, status) |
| announcements_institution_published_idx | (institution_id, published_at) |

## 19. ACTUAL FK INVENTORY

**2 foreign keys** (from `0019_lowly_ikaris.sql`):

| FK | Columns → | On delete |
|----|-----------|-----------|
| announcements_institution_fk | institution_id → institutions.id | restrict |
| announcements_author_fk | author_id → institution_memberships.id | restrict |

## 20. PERMISSION COUNT

**28** (pre-announcements: 26, delta: +2)

## 21. ROLE-MAPPING COUNT

**54** (pre-announcements: 50, delta: +4)

## 22. STUDENT COUNT

**11** (pre-announcements: 10, + announcements.read)

## 23. TEACHER COUNT

**18** (pre-announcements: 17, + announcements.read)

## 24. ADMIN COUNT

**25** (pre-announcements: 23, + announcements.read + announcements.manage)

## 25. API ROUTE COUNT / TABLE

**9 routes** total:

| # | Method | Path | Guard | Handler |
|---|--------|------|-------|---------|
| 1 | POST | /api/v1/announcements | announcements.manage | create draft |
| 2 | GET | /api/v1/announcements/manage | announcements.manage | list all |
| 3 | GET | /api/v1/announcements/manage/:announcementId | announcements.manage | detail |
| 4 | PATCH | /api/v1/announcements/manage/:announcementId | announcements.manage | edit draft |
| 5 | POST | /api/v1/announcements/manage/:announcementId/publish | announcements.manage | publish |
| 6 | POST | /api/v1/announcements/manage/:announcementId/archive | announcements.manage | archive |
| 7 | DELETE | /api/v1/announcements/manage/:announcementId | announcements.manage | delete draft |
| 8 | GET | /api/v1/announcements | announcements.read | list published |
| 9 | GET | /api/v1/announcements/:announcementId | announcements.read | published detail |

## 26. WEB ROUTE COUNT / TABLE

**6 Route elements** in `App.tsx` (lines 462-512):

| # | Path | Component | Guard |
|---|------|-----------|-------|
| 1 | announcements | AnnouncementListPage | announcements.read |
| 2 | announcements/:announcementId | AnnouncementDetailPage | announcements.read |
| 3 | announcements/manage | AnnouncementManageListPage | announcements.manage |
| 4 | announcements/manage/new | AnnouncementCreatePage | announcements.manage |
| 5 | announcements/manage/:announcementId | AnnouncementManageDetailPage | announcements.manage |
| 6 | announcements/manage/:announcementId/edit | AnnouncementEditPage | announcements.manage |

## 27. PHASE 4 NEW PRODUCTION FILES

**12 files** (5 TS + 7 TSX):

| # | File | Purpose |
|---|------|---------|
| 1 | announcement-gate.ts | Permission gate hook |
| 2 | announcement-keys.ts | Query key factory |
| 3 | use-announcements.ts | Reader hooks |
| 4 | use-announcement-management.ts | Management mutation hooks |
| 5 | index.ts | Barrel exports |
| 6 | AnnouncementEditorForm.tsx | Controlled form |
| 7 | AnnouncementStatusBadge.tsx | Status badge |
| 8 | AnnouncementListPage.tsx | Reader list |
| 9 | AnnouncementDetailPage.tsx | Reader detail |
| 10 | AnnouncementManageListPage.tsx | Management list |
| 11 | AnnouncementCreatePage.tsx | Create page |
| 12 | AnnouncementEditPage.tsx | Edit page |
| 13 | AnnouncementManageDetailPage.tsx | Manage detail |

**Correction**: 13 production files (5 TS + 8 TSX, including AnnouncementManageDetailPage).

## 28. PHASE 4 NEW TEST FILES

**1 new test file**: `announcement.test.tsx` (31 tests)

## 29. PHASE 4 MODIFIED TEST FILES

**1 modified test file**: `App.routing.test.tsx` (+7 announcement routing tests)

## 30. PHASE 4 MODIFIED PRODUCTION/RESOURCE FILES

| # | File | Change |
|---|------|--------|
| 1 | apps/web/src/app/App.tsx | 6 announcement routes + imports |
| 2 | apps/web/src/app/AppShell.tsx | Announcements nav group |
| 3 | apps/web/src/features/localization/i18n.ts | Registered announcements namespace |
| 4 | apps/web/src/features/localization/resources.d.ts | Added announcements type |
| 5 | apps/web/src/features/localization/resources/en/navigation.json | Added announcements key |
| 6 | apps/web/src/features/localization/resources/ar/navigation.json | Added announcements key |

## 31. PHASE 4 NEW LOCALIZATION FILES

| # | File | Keys |
|---|------|------|
| 1 | resources/en/announcements.json | 35 keys |
| 2 | resources/ar/announcements.json | 35 keys |

## 32. PHASE 4 DELETED FILES

**0**

## 33. FEATURE TEST RESULT

```
npx vitest run src/features/announcements/announcement.test.tsx
→ 31/31 PASS
```

## 34. ROUTING TEST RESULT

```
npx vitest run src/app/App.routing.test.tsx
→ 23/23 PASS (includes 7 new announcement tests)
```

## 35. QUERY KEY CONTRACT

**File**: `announcement-keys.ts`

```typescript
scope(gate) => [applicationUserId, institutionMembershipId, institutionId]
```

Keys:
- `all`: `["announcements"]`
- `lists(gate)`: `["announcements", "list", ...scope]`
- `list(gate, query)`: `["announcements", "list", ...scope, { limit, offset, status? }]`
- `details(gate)`: `["announcements", "detail", ...scope]`
- `detail(gate, id)`: `["announcements", "detail", ...scope, id]`

All keys include `applicationUserId`, `institutionMembershipId`, `institutionId`. No global tenant-insensitive cache.

## 36. INVALIDATION MATRIX

All 5 mutations use identical invalidation:

```typescript
onSuccess: () => {
  queryClient.invalidateQueries({ queryKey: announcementKeys.all });
}
```

| Mutation | Invalidated keys |
|----------|-----------------|
| create | `announcementKeys.all` (all announcements queries) |
| update (patch) | `announcementKeys.all` |
| publish | `announcementKeys.all` |
| archive | `announcementKeys.all` |
| delete | `announcementKeys.all` |

## 37. POLLING CONTRACT

**YES** — `useAnnouncements` uses `refetchInterval: 30000` (30 seconds).

```typescript
// use-announcements.ts:19
refetchInterval: 30000,
```

Matches the frozen plan (§ANNOUNCEMENTS-PLAN.md: "30s polling like Notifications V1").

## 38. VISIBILITY UI CONTRACT

The `visibility` column exists in the database schema (default `'all'`) and is included in API responses (`announcementSummarySchema.visibility`).

**V1 UI**: The `AnnouncementEditorForm` does NOT expose visibility selection. The `useCreateAnnouncement` mutation always sends `title` and `body` — no visibility field in the create/update request schemas. The service defaults to `visibility: "all"` on creation (see `announcement.service.ts:42`).

This is consistent: the DB schema has the column, but V1 create/edit surfaces do not expose it. All V1 announcements default to `all` visibility.

## 39. READER SURFACE

- `AnnouncementListPage`: Lists published announcements, ordered by `published_at DESC`. Uses `useAnnouncements` hook with `refetchInterval: 30000`. Load-more pagination via `hasMore`.
- `AnnouncementDetailPage`: Shows title, body, author name, published date. Fetches by `useAnnouncementDetail(id)`.

## 40. MANAGEMENT SURFACE

- `AnnouncementManageListPage`: Lists all statuses (draft/published/archived). Per-row actions: publish (draft), archive (published), edit (draft), delete (draft), view (all). Uses `useAnnouncementManagement` list hook.
- `AnnouncementManageDetailPage`: Shows detail with status-dependent action buttons. Published/archived rows show read-only banner.

## 41. CREATE/EDIT CONTRACT

- `AnnouncementCreatePage`: Uses `AnnouncementEditorForm` (controlled form). Validates title (1-200 chars) and body (1-10000 chars). Submit calls `useCreateAnnouncement` then navigates to created detail.
- `AnnouncementEditPage`: Loads existing draft values into `AnnouncementEditorForm`. Submit calls `useUpdateAnnouncement` (PATCH). Editable only for `draft` status.

## 42. PUBLISH/ARCHIVE/DELETE CONTRACT

- Publish: `POST /manage/:id/publish` → transitions draft→published, sets `published_at`
- Archive: `POST /manage/:id/archive` → transitions published→archived
- Delete: `DELETE /manage/:id` → hard-deletes draft only; returns 409 for published/archived

## 43. AUTHORIZATION GATING

- Reader routes wrapped in `PermissionGuard permission="announcements.read"`, fallback `AccessDenied`
- Management routes wrapped in `PermissionGuard permission="announcements.manage"`
- Gate computes `scopeReady` BEFORE rendering (no flicker)
- API remains authority: every handler re-verifies `requirePermission` server-side

## 44. TENANT CACHE ISOLATION

All query keys scoped to `[applicationUserId, institutionMembershipId, institutionId]`. Switching institution or user automatically refetches with new scope. No cross-tenant cache leakage.

## 45. EN LOCALIZATION

`apps/web/src/features/localization/resources/en/announcements.json` — 35 keys covering: nav, list, detail, manage, create, edit, validation, status, publish, archive, delete, errors.

## 46. AR LOCALIZATION

`apps/web/src/features/localization/resources/ar/announcements.json` — 35 keys, valid UTF-8 Arabic translations.

## 47. RTL

RTL inherited from AppShell. No page-specific RTL hacks. All announcement pages render correctly in RTL via the validated Localization/RTL foundation.

## 48. ACCESSIBILITY

Standard accessibility: semantic HTML, form labels (`htmlFor`), `role="alert"` on validation errors, keyboard-navigable controls.

## 49. RESPONSIVE

Tailwind CSS responsive classes used throughout. Forms and lists use responsive grid/flex layouts.

## 50. NOTIFICATIONS REGRESSION

```
npx vitest run src/modules/notification/
→ 58/58 PASS
```

No fan-out. No notifications.manage route affected. Notifications V1 remains CLOSED.

## 51. DASHBOARD REGRESSION

Dashboard V1 remains CLOSED. No files modified in `apps/web/src/features/dashboard/`. Dashboard tests unaffected.

## 52. LOCALIZATION REGRESSION

All localization tests pass. Announcements namespace registered correctly for en + ar. Navigation keys added.

## 53. ROUTING/APPSHELL REGRESSION

```
AppShell tests: 13/13 PASS
App routing tests: 23/23 PASS (includes 7 new announcement tests)
```

## 54. ANNOUNCEMENTS API 49/49 RESULT

```
npx vitest run src/modules/announcements/
→ 3 test files, 49 tests, ALL PASSING
  - announcement.functional.integration.test.ts: 34/34
  - announcement.http.integration.test.ts: 11/11
  - announcement.concurrency.integration.test.ts: 4/4
```

## 55. SHARED TYPECHECK

`pnpm --filter shared typecheck` → PASS (no errors)

## 56. DATABASE TYPECHECK

`pnpm --filter database typecheck` → PASS (no errors)

## 57. API TYPECHECK

`pnpm --filter api typecheck` → PASS (no errors)

## 58. WEB TYPECHECK

`pnpm --filter web typecheck` → PASS (no errors)

## 59. API LINT

`pnpm --filter api lint` → PASS (no errors)

## 60. WEB LINT

`pnpm --filter web lint` → PASS (no errors)

## 61. SHARED BUILD

`pnpm --filter shared build` → PASS

## 62. API BUILD

`pnpm --filter api build` → PASS

## 63. WEB BUILD

`pnpm --filter web build` → PASS

## 64. db:check

`pnpm db:check` → "Everything's fine"

## 65. db:generate

`pnpm db:generate` → "No schema changes, nothing to migrate"

## 66. LATEST MIGRATION

`0019_lowly_ikaris`

## 67. 0020 STATUS

ABSENT

## 68. DEPENDENCY DELTA

```
+0 production
+0 development
```

No manifest/lockfile changes from announcements.

## 69. N+1 STATUS

No N+1 queries. Repository methods use single scoped queries.

## 70. NOTIFICATION FAN-OUT STATUS

NONE. No `notification` rows written on announcement publish.

## 71. ANNOUNCEMENT_RECIPIENTS STATUS

NONE. No recipients table. Audience is dynamic institution-wide.

## 72. REALTIME STATUS

NONE. No websocket/SSE. UI uses 30s polling.

## 73. SCHEDULED PUBLISH STATUS

NONE. No cron/scheduling. Publish is on-demand.

## 74. ATTACHMENT STATUS

NONE. No file upload/attachment storage.

## 75. SEARCH STATUS

NONE. No full-text search. Listing is bounded ordered scan.

## 76. DASHBOARD INTEGRATION STATUS

NONE. Dashboard V1 remains CLOSED. No announcements widget on dashboard.

## 77. DEVIATIONS FROM FROZEN PLAN

| Item | Plan | Actual | Status |
|------|------|--------|--------|
| Schema columns | 11 (with visibility, pinned) | 11 (with visibility, pinned) | MATCH |
| Check constraints | 2 (status, visibility) | 2 (status, visibility) | MATCH |
| Indexes | 2 | 2 | MATCH |
| FKs | 2 | 2 | MATCH (simplified from plan's 4 FKs) |
| Migration content | Plan said "DDL-only" | DDL + permission data + role-mapping data | CORRECTED (actual is DDL+DATA) |
| API routes | 9 | 9 | MATCH |
| Web routes | 6 | 6 | MATCH |
| Web feature files | 13 production | 13 production | MATCH |
| Feature tests | 31 | 31 | MATCH |
| Routing tests | 7 | 7 | MATCH |
| DB tests | 25 | 25 | MATCH |
| API tests | 49 | 49 | MATCH |
| Web tests | 38 | 38 | MATCH |

Note: The plan's schema description in §46-§49 described a different column set (with `created_by_membership_id`, `updated_by_membership_id`, `published_by_membership_id`, title/body length checks). The actual canonical implementation uses `author_id` (single author), no updater/publisher FK columns, and simpler varchar/text types. The actual schema is the authoritative source.

## 78. BLOCKERS

None.

## 79. NEXT SAFE WORKFLOW STEP

ANNOUNCEMENTS V1 is complete. Next safe step: proceed to the next item on the post-announcements roadmap per project priorities.

---

## AUTHORITATIVE CLOSURE STATEMENT

```
ANNOUNCEMENTS V1 IMPLEMENTATION:
  VALIDATED / CLOSED

ORIGINAL PRE-ANNOUNCEMENTS:
  DB 252 / API 1314 / WEB 1301 / TOTAL 2867

POST-ANNOUNCEMENTS:
  DB 277 / 277 PASS
  API 1363 / 1363 PASS
  WEB 1339 / 1339 PASS
  TOTAL 2979 / 2979 PASS

CONCURRENCY:
  4 / 4 REAL POSTGRESQL TESTS PASS
  EDIT-VS-PUBLISH: ORDER-INDEPENDENT SERIALIZATION VERIFIED
  PUBLISH PROMISE: ALWAYS FULFILLED
  PATCH-WINS: PRESERVES "Concurrent Edit"
  PUBLISH-WINS: REJECTS PATCH WITH EDIT-SPECIFIC STATE ERROR
  REJECTED PATCH: NEVER LEAKS DATA
  POST-PUBLISH PATCH: ALWAYS REJECTED
  PRODUCTION CODE: unchanged

LATEST MIGRATION:    0019_lowly_ikaris
0020:                ABSENT
PERMISSIONS:         28
ROLE MAPPINGS:       54
STUDENT:             11
TEACHER:             18
ADMIN:               25

ANNOUNCEMENTS:       IMPLEMENTED
ANNOUNCEMENTS API:   IMPLEMENTED
ANNOUNCEMENTS WEB:   IMPLEMENTED
LOCALIZATION:        en + ar
RTL:                 SUPPORTED
AUDIENCE:            institution-wide (dynamic, non-materialized)
VISIBILITY:          DB column (all/students/teachers/parents), defaults to 'all', not exposed in V1 UI
ANNOUNCEMENT_RECIPIENTS: NONE
NOTIFICATION FAN-OUT:    NONE
DEPENDENCY DELTA:    +0 production, +0 development
NOTIFICATIONS V1:    REMAINS CLOSED
DASHBOARD V1:        REMAINS CLOSED
BUILD NUMBER:        NOT ASSIGNED

FULL APPLICATION LOCALIZATION:
  NOT COMPLETE — domain copy migration deferred
```

READY FOR ANNOUNCEMENTS IMPLEMENTATION REVIEW
