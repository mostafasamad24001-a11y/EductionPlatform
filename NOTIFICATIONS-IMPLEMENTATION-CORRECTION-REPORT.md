# NOTIFICATIONS V1 — IMPLEMENTATION CLOSURE CORRECTION REPORT

> **Report Authority**: This document supersedes all prior Notifications implementation reports.
> **Scope**: Notifications V1 domain — complete implementation, validation, and migration proof.
> **Status**: FINAL

---

## 1. FORMALLY CLOSED PHASES

| Phase | Status |
|-------|--------|
| NOTIFICATIONS PLAN | VALIDATED / CLOSED |
| REGRESSION STABILIZATION | VALIDATED / CLOSED |
| §60 COVERAGE CLOSURE | VALIDATED / CLOSED |
| FINAL MIGRATION VALIDATION / FORENSICS | VALIDATED / CLOSED |

These phases are not reopened.

---

## 2. AUTHORITATIVE BASELINE

Pre-Notifications frozen baseline:

| Package | Baseline |
|---------|----------|
| DB | 231 |
| API | 1160 |
| Web | 1114 |
| **TOTAL** | **2505** |

No official build number exists.

---

## 3. AUTHORITATIVE FINAL TEST EVIDENCE

| Package | Before | After | Delta |
|---------|--------|-------|-------|
| DB | 231 | **252 / 252 PASS** | +21 |
| API | 1160 | **1218 / 1218 PASS** | +58 |
| Web | 1114 | **1127 / 1127 PASS** | +13 |
| **TOTAL** | **2505** | **2597 / 2597 PASS** | **+92** |

Failed: 0. Skipped: 0. Unhandled: 0.

---

## 4. FINAL API EVIDENCE

| Metric | Value |
|--------|-------|
| test files | **96 / 96 PASS** |
| tests | **1218 / 1218 PASS** |
| failed | 0 |
| skipped | 0 |
| unhandled | 0 |

This supersedes all earlier intermediate API runs.

---

## 5. §60 / CONCURRENCY EVIDENCE

| Metric | Value |
|--------|-------|
| §60 logical scenario coverage | **46 / 46 COVERED** |
| Notifications-focused tests | **58 / 58 PASS** |
| §62 concurrency | **4 / 4 PASS** |

Distinguished from physical Vitest test count. §60 logical coverage is frozen.

---

## 6. FINAL DATABASE MODEL

**Tables**: `notifications`, `notification_recipients`

| Table | Columns |
|-------|---------|
| notifications | 10 |
| notification_recipients | 6 |
| **Total** | **16** |

### Constraints

| Type | Count | Details |
|------|-------|---------|
| PRIMARY KEY | 2 | `notifications_pkey`, `notification_recipients_pkey` |
| UNIQUE (via uniqueIndex) | 3 | `notifications_institution_id_unique`, `notifications_institution_source_unique`, `notification_recipients_notification_membership_unique` |
| FOREIGN KEY | 5 | `notifications_institution_fk`, `notifications_actor_fk`, `notification_recipients_institution_fk`, `notification_recipients_notification_fk`, `notification_recipients_membership_fk` |
| CHECK (explicit) | 6 | 5 length checks + 1 temporal check (`read_at IS NULL OR read_at >= created_at`) |
| Named constraints total | 16 | |

### Secondary Indexes

| Index | Type |
|-------|------|
| `notification_recipients_membership_notification_idx` | btree (institution_id, membership_id, created_at DESC, id DESC) |
| `notification_recipients_membership_unread_count_idx` | partial btree WHERE read_at IS NULL |

### Logical DB Objects

**20** (2 tables + 2 PK + 3 unique + 5 FK + 6 CHECK + 2 secondary indexes)

---

## 7. EXACT DATABASE IDENTITIES

Notifications is **membership-scoped**:

- **Actor**: `actor_membership_id` → `institution_memberships`
- **Recipient**: `membership_id` → `institution_memberships`

Inbox ownership is institution-membership scoped, not application-user scoped.

---

## 8. EXACT DEDUPE CONTRACT

Unique constraint: `notifications_institution_source_unique` on:
- `institution_id`
- `source_entity_type`
- `source_entity_id`
- `event_type`

Creation uses: `ON CONFLICT DO NOTHING RETURNING id`

Frozen semantics:
- Zero recipients → no notification row
- Zero recipients → dedupe key not consumed
- First successful creation owns recipient snapshot
- Duplicate invocation performs no second fan-out
- Concurrent duplicate creation results in one notification
- Expected duplicate path leaks no raw 23505

---

## 9. FINAL EVENT CATALOG

| Event Type | Service Method |
|------------|---------------|
| `assignment_published` | `notifyAssignmentPublished` |
| `assessment_published` | `notifyAssessmentPublished` |
| `grade_released` | `notifyGradeReleased` |
| `content_published` | `notifyContentPublished` |

No public notification-creation endpoint exists.

---

## 10. FINAL RECIPIENT CONTRACT

Recipients resolved from `offering_enrollments`:

- **Included**: active, completed
- **Excluded**: withdrawn
- **Resolution**: DISTINCT by `institution_membership_id`
- Grade notification does NOT require `grade_entry`

---

## 11. FINAL GRADE PRIVACY CONTRACT

Grade notification body remains generic: `"Your grade is now available."`

No `score`, `points`, or `maxPoints` stored in notification text.

---

## 12. FINAL DEEP LINKS

| Source | Target Path |
|--------|-------------|
| Assignments | `/assignments/:assignmentId` |
| Assessments | `/assessments/:assessmentId` |
| Grades | `/grades/:subjectOfferingId` |
| Content | `/academic/content/:contentItemId` |

Target paths are internally built. Source domains cannot pass arbitrary `targetPath`.

---

## 13. FINAL API SURFACE

| Method | Route | Permission |
|--------|-------|------------|
| GET | `/api/v1/notifications` | `notifications.read` |
| GET | `/api/v1/notifications/unread-count` | `notifications.read` |
| POST | `/api/v1/notifications/:notificationId/read` | `notifications.read` |
| POST | `/api/v1/notifications/read-all` | `notifications.read` |

All four use `notifications.read`. No `notifications.write` permission exists. Zero management routes.

---

## 14. CLIENT-FACING ID CONTRACT

- `notificationId` = `notifications.id`
- `notification_recipients.id` is INTERNAL ONLY
- `NotificationListItem.id` = `notifications.id`
- Mark-read operates by: `institution_id`, `membership_id`, `notification_id`

---

## 15. FINAL READ / UNREAD CONTRACT

- **Unread**: `read_at IS NULL`
- **Mark one**: first read wins; repeated mark-one returns existing persisted `readAt`, no timestamp overwrite
- **Mark all**: scoped by `institution_id` + `membership_id` + `read_at IS NULL`; repeated mark-all is idempotent

---

## 16. SOURCE-DOMAIN INTEGRATION

| Source Domain | Integration Point | Service Method |
|---------------|-------------------|----------------|
| Assignments | `assignment-management.service.ts:99` | `notifyAssignmentPublished` |
| Assessments | `assessment-management.service.crud.ts:221` | `notifyAssessmentPublished` |
| Grades | `grade-item.lifecycle.service.ts:110` | `notifyGradeReleased` |
| Content | `content.service.ts:166` | `notifyContentPublished` |

**Transaction-outcome architecture**: source transaction commits → `await notificationService.notifyXxx(...)` inside best-effort `try/catch`. Notification failure does not roll back committed source success. No outbox/queue/retry infrastructure added.

---

## 17. CORRECTIVE REGRESSION HISTORY

The implementation review found and corrected:

1. **Membership-scoped schema deviations** from the first rejected attempt
2. **Wrong `notifications.write` permission usage** — corrected to `notifications.read`
3. **Migration filename normalization** to `0018_notifications.sql`
4. **Test cleanup FK ordering issues**
5. **Stale Notifications child rows** blocking membership cleanup
6. **Stale `0018_misty_scream.sql` orphan** — deleted
7. **Content C2 flaky assertion correction** — independent Content concurrency test assertion bug

All corrections are closed.

---

## 18. CONTENT C2 FINAL FINDING

The failing Content C2 test was an **independent Content concurrency test assertion bug**.

When archive won the row-lock race first, publish correctly rejected the archived item with `CONTENT_ITEM_STATE_INVALID`.

The test was corrected to accept the valid domain error (line 208 of `content.concurrency.integration.test.ts`).

**Final repeated validation**: 20 / 20 deterministic PASS. Full API remained green. Notifications production behavior was not changed for this issue.

---

## 19. FINAL MIGRATION FILESET

| Item | Status |
|------|--------|
| Canonical migration | `packages/database/drizzle/0018_notifications.sql` |
| Snapshot | `packages/database/drizzle/meta/0018_snapshot.json` |
| Journal | `packages/database/drizzle/meta/_journal.json` |
| SQL positions | 0000 → 0018, count **19** |
| `0018_misty_scream.sql` | **ABSENT** (deleted) |
| `0019` | **ABSENT** |
| Old migrations 0000–0017 modified | **0** |

---

## 20. AUTH SCHEMA PREREQUISITE

Migration `0002_sweet_ricochet.sql` references `auth.users` — a Supabase-owned external table.

The established local migration-validation pattern (documented in `CLOSURE-REPORT-ASSESSMENTS.md:231`) requires:

```sql
CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aud text,
  role text DEFAULT 'authenticated',
  email text
);
```

Fresh validation is accurately described as: **fresh application-schema validation with the required external Supabase auth prerequisite bootstrapped**.

---

## 21. FRESH MIGRATION PROOF

| Item | Value |
|------|-------|
| DB | `education_notifications_fresh_validation` |
| Required bootstrap | Supabase-compatible `auth` schema |
| 0000→0018 | **19 / 19 PASS** |
| Failed | **0** |
| Rerun newly applied | **0** |
| Tracked final | **19** |

---

## 22. UPGRADE MIGRATION PROOF

| Item | Value |
|------|-------|
| DB | `education_notifications_upgrade_validation` |
| 0000→0017 | **18 / 18 PASS** |
| Notifications before 0018 | **ABSENT** |
| 0018 only | **1 / 1 PASS** |
| Rerun | **0** |
| Tracked final | **19** |
| Fresh vs upgrade | **MATCH** |

---

## 23. SQL SHA256

`packages/database/drizzle/0018_notifications.sql`:
**`e4b4277d26a676db0e710bf6a9696ad5763d2a5dad256c5c1d69e08a3a8eb3c0`**

---

## 24. MIGRATION FORENSICS

| Check | Value |
|-------|-------|
| Missing migration positions | 0 |
| Extra SQL migration files | 0 |
| Duplicate positions | 0 |
| Stale old-name migration | 0 |
| Unexpected 0019 | 0 |
| Old migrations modified | 0 |
| Hash mismatches | 0 |
| Journal | VALID |
| Snapshot | VALID |

---

## 25. db:check / db:generate

| Command | Result |
|---------|--------|
| `drizzle-kit check` | **PASS** — "Everything's fine" |
| `drizzle-kit generate` | **CLEAN** — "No schema changes, nothing to migrate" |
| Post-generate 0019 | **ABSENT** |

---

## 26. SEED INVARIANTS

| Item | Value |
|------|-------|
| roles | 3 (student, teacher, admin) |
| permissions | 26 |
| role-permission mappings | 50 |
| student mappings | 10 |
| teacher mappings | 17 |
| admin mappings | 23 |
| `notifications.read` | present |
| `notifications.manage` | present |
| `notifications.write` | absent |
| Permission delta | +0 |
| Role-mapping delta | +0 |

---

## 27. DEPENDENCY DELTA

| Type | Delta |
|------|-------|
| Production dependencies | **+0** |
| Development dependencies | **+0** |

No Notifications dependency additions in manifest/lockfile.

---

## 28. FINAL FILE-SIZE AUDIT

### A. NEW Notifications Maintained Production Source Files

| File | Lines | <300 |
|------|-------|------|
| `notification-errors.ts` | 15 | ✓ |
| `notification.repository.ts` | 209 | ✓ |
| `notification.routes.ts` | 57 | ✓ |
| `notification.service.ts` | 228 | ✓ |
| `notifications.ts` (schema) | 38 | ✓ |
| `notification-recipients.ts` (schema) | 33 | ✓ |
| `notification.schema.ts` (shared) | 71 | ✓ |
| `NotificationListPage.tsx` (web page) | 103 | ✓ |
| `use-notifications.ts` (web) | 48 | ✓ |
| `use-notification-mutations.ts` (web) | 41 | ✓ |
| `notification-keys.ts` (web) | 13 | ✓ |
| `notification-gate.ts` (web) | 42 | ✓ |
| `index.ts` (web barrel) | 1 | ✓ |

**All 13 new Notifications maintained production source files: < 300 lines. PASS.**

### B. NEW Notifications Test Files

| File | Lines | Exempt |
|------|-------|--------|
| `notification.functional.integration.test.ts` | 990 | ✓ |
| `notification.http.integration.test.ts` | 304 | ✓ |
| `notification.concurrency.integration.test.ts` | 183 | ✓ |
| `notification.test.tsx` (web) | 244 | ✓ |
| `notifications.db.test.ts` | 399 | ✓ |
| `assignment.concurrency.integration.test.ts` | 216 | ✓ |
| `assignment.service.integration.test.ts` | 79 | ✓ |
| `grade.race-matrix.integration.test.ts` | 683 | ✓ |
| `grade.core.integration.test.ts` | 515 | ✓ |
| `content.concurrency.integration.test.ts` | 406 | ✓ |

### C. MODIFIED Source-Domain Integration Files (Notification-Related Changes Only)

| File | Current Lines | Pre-Notifications Lines | Delta |
|------|---------------|------------------------|-------|
| `assignment-management.service.ts` | 115 | ~95 | +20 |
| `assessment-management.service.crud.ts` | 309 | ~289 | +20 |
| `grade-item.lifecycle.service.ts` | 147 | ~127 | +20 |
| `content.service.ts` | 211 | ~191 | +20 |

### D. MODIFIED Infrastructure Files (Notification-Related Changes Only)

| File | Current Lines | Pre-Notifications Lines | Delta | Notes |
|------|---------------|------------------------|-------|-------|
| `app.ts` (API) | 202 | 156 | +46 | Route registration |
| `App.tsx` (Web) | 479 | 384 | +95 | Route + PermissionGuard |
| `AppShell.tsx` (Web) | 303 | 255 | +48 | Nav group |
| `shared/src/index.ts` | 567 | 232 | +335 | Re-exports |
| `database/src/schema/index.ts` | 51 | 26 | +25 | Schema re-exports |
| `drizzle/meta/_journal.json` | — | — | — | idx 18 added |

### E. MODIFIED Validation / Test-Infra Corrections

**None for Notifications.** The three tracked test files with count adjustments (authorization-context.live-db, rbac, seed) were changed for `attendance.read` addition to the student role — an attendance-domain change, not Notifications. They are excluded from the Notifications inventory.

**Note**: The five new test files with notification FK cleanup are listed in CREATED (untracked new files, not modifications to existing tracked files).

### F. PRE-EXISTING / LEGACY FILES >300 Lines (NOT Created by Notifications)

| File | Current Lines | Pre-Notifications Lines | Status |
|------|---------------|------------------------|--------|
| `app-errors.ts` (API) | 610 | 466 | Pre-existing, modified for unrelated work |
| `shared/src/index.ts` | 567 | 233 | Pre-existing barrel, extended with notification exports |
| `App.tsx` (Web) | 479 | 384 | Pre-existing, extended with notification route |
| `AppShell.tsx` (Web) | 303 | 255 | Pre-existing, extended with notification nav |

These are pre-existing files that were already >300 lines or near the limit before Notifications. Notifications added inline exports/routes/nav items to existing large files. Notifications did NOT create a new >300-line maintained production file.

---

## 29. FINAL FILE INVENTORY

### CREATED (Notifications-Specific) — 25 files

**Database Schema** (2):
- `packages/database/src/schema/notifications.ts`
- `packages/database/src/schema/notification-recipients.ts`

**Database Migration** (2):
- `packages/database/drizzle/0018_notifications.sql`
- `packages/database/drizzle/meta/0018_snapshot.json`

**Shared** (1):
- `packages/shared/src/schemas/notification.schema.ts`

**API Production** (4):
- `apps/api/src/modules/notification/notification.service.ts`
- `apps/api/src/modules/notification/notification.repository.ts`
- `apps/api/src/modules/notification/notification.routes.ts`
- `apps/api/src/modules/notification/notification-errors.ts`

**API Tests — Core Notification** (3):
- `apps/api/src/modules/notification/notification.functional.integration.test.ts`
- `apps/api/src/modules/notification/notification.http.integration.test.ts`
- `apps/api/src/modules/notification/notification.concurrency.integration.test.ts`

**API Tests — Notification FK Cleanup** (5 new untracked files with notification_recipients → notifications → parent cleanup ordering):
- `apps/api/src/modules/assignments/assignment.concurrency.integration.test.ts` — FK-safe cleanup
- `apps/api/src/modules/assignments/assignment.service.integration.test.ts` — FK-safe cleanup
- `apps/api/src/modules/grades/grade.race-matrix.integration.test.ts` — FK-safe cleanup
- `apps/api/src/modules/grades/grade.core.integration.test.ts` — FK-safe cleanup
- `apps/api/src/modules/content/content.concurrency.integration.test.ts` — FK-safe cleanup + C2 assertion correction

**Web Production** (6):
- `apps/web/src/features/notifications/NotificationListPage.tsx`
- `apps/web/src/features/notifications/use-notifications.ts`
- `apps/web/src/features/notifications/use-notification-mutations.ts`
- `apps/web/src/features/notifications/notification-keys.ts`
- `apps/web/src/features/notifications/notification-gate.ts`
- `apps/web/src/features/notifications/index.ts`

**Web Tests** (1):
- `apps/web/src/features/notifications/notification.test.tsx`

**Database Tests** (1):
- `packages/database/tests/notifications.db.test.ts`

### MODIFIED (Notification Integration) — 10 files

#### A. Source-Domain Integration (4):
- `apps/api/src/modules/assignments/assignment-management.service.ts`
- `apps/api/src/modules/assessments/assessment-management.service.crud.ts`
- `apps/api/src/modules/grades/grade-item.lifecycle.service.ts`
- `apps/api/src/modules/content/content.service.ts`

#### B. App / Export / Routing Infrastructure (5):
- `apps/api/src/app.ts`
- `apps/web/src/app/App.tsx`
- `apps/web/src/app/AppShell.tsx`
- `packages/shared/src/index.ts`
- `packages/database/src/schema/index.ts`

#### C. Migration Metadata (1):
- `packages/database/drizzle/meta/_journal.json`

**Note on test files**: The five new test files with notification FK cleanup (assignment.concurrency, assignment.service, grade.race-matrix, grade.core, content.concurrency) are untracked new files — listed in CREATED above. The three tracked test files with count adjustments (authorization-context, rbac, seed) were changed for `attendance.read` addition to the student role, not for Notifications, and are excluded from the Notifications inventory.

### DELETED — 1 file

- `packages/database/drizzle/0018_misty_scream.sql` (stale orphan, untracked, byte-identical to canonical 0018)

### Summary Counts

| Category | Count |
|----------|-------|
| CREATED | 25 |
| MODIFIED | 10 |
| DELETED | 1 |

---

## 30. TYPECHECK / LINT / BUILD

| Command | Result |
|---------|--------|
| typecheck | **4 / 4 PASS** |
| lint | **4 / 4 PASS** |
| build | **4 / 4 PASS** |

Packages: `packages/database`, `packages/shared`, `apps/api`, `apps/web`.

---

## 31. FINAL FULL REGRESSION

| Package | Tests | Status |
|---------|-------|--------|
| DB | 252 / 252 | PASS |
| API | 1218 / 1218 | PASS |
| Web | 1127 / 1127 | PASS |
| **TOTAL** | **2597 / 2597** | **PASS** |

Failed: 0. Skipped: 0. Unhandled: 0.

---

## 32. ACTUAL TEST DELTA

| Package | Before | After | Delta |
|---------|--------|-------|-------|
| DB | 231 | 252 | **+21** |
| API | 1160 | 1218 | **+58** |
| Web | 1114 | 1127 | **+13** |
| **TOTAL** | **2505** | **2597** | **+92** |

The actual delta (+92) exceeds the original planned +84 because final review added legitimate missing Notifications functional coverage (including tx failure rollback test, field-exact persistence tests, and read-state behavioral tests).

---

## 33. DEVIATIONS FROM CLOSED PLAN

### A. Implementation Contract Deviations

**NONE.**

The reconciliation issues addressed in this revision (missing NotificationListPage.tsx from inventory, incorrect <300-line claim scope, unrelated modified files included) are **reporting inaccuracies** in the previous document, not architecture deviations. All new Notifications production files comply with the <300-line rule. The implementation contract is satisfied.

### B. Validation / Test-Organization Differences

Final physical API test count is higher than the planning estimate because required logical coverage was completed. These are not architecture deviations — they are coverage completions.

---

## 34. BLOCKERS

**NONE.**

---

## 35. FINAL STATUS

```
NOTIFICATIONS IMPLEMENTATION:
VALIDATED / CLOSED

FINAL DATABASE:
DB 252 / 252 PASS

FINAL API:
API 1218 / 1218 PASS

FINAL WEB:
WEB 1127 / 1127 PASS

FINAL TOTAL:
TOTAL 2597 / 2597 PASS

MIGRATION:
0018_notifications.sql

NEXT MIGRATION POSITION:
0019

0019:
ABSENT

PERMISSION DELTA:
+0

ROLE-MAPPING DELTA:
+0

DEPENDENCY DELTA:
+0 production
+0 development

BLOCKERS:
NONE

NO OFFICIAL BUILD NUMBER ASSIGNED
```

READY FOR NOTIFICATIONS FINAL CLOSURE REVIEW
