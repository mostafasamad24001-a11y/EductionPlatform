# POST-NOTIFICATIONS ROADMAP AUDIT

> **Type**: AUDIT / PLANNING ONLY
> **Status**: VALIDATED / CLOSED
> **Date**: 2026-09-15
> **Authority**: Repository inspection — all findings sourced from actual codebase

---

## 1. CURRENT CLOSED BASELINE

| Suite | Count | Status |
|-------|-------|--------|
| DB | 252 | PASS |
| API | 1218 | PASS |
| Web | 1127 | PASS |
| **TOTAL** | **2597** | **ALL PASS** |

**Latest migration**: `0018_notifications.sql`
**Next available migration position**: `0019` (ABSENT)
**Build number**: No official build number assigned after Build 3.4

---

## 2. CLOSED DOMAIN INVENTORY

| # | Domain | Permission(s) | Tables | API Module | Web Feature | Status |
|---|--------|---------------|--------|------------|-------------|--------|
| 1 | Identity / Auth | `users.read`, `users.manage` | `application_users` | `account`, `me` | `auth`, `account-activation` | CLOSED |
| 2 | Institutions | `institutions.read`, `institutions.manage` | `institutions` | `tenant` | `institutions` | CLOSED |
| 3 | Memberships | `memberships.read`, `memberships.manage` | `institution_memberships`, `membership_roles`, `roles`, `role_permissions`, `permissions` | `memberships` | `admin-invitations`, `participation` | CLOSED |
| 4 | Academic Structure | `academics.read`, `academics.manage` | `academic_years`, `academic_terms`, `academic_programs`, `academic_levels`, `academic_cohorts`, `subjects`, `subject_offerings`, `rooms`, `session_types` | `academic-*`, `subject-offerings`, `rooms`, `session-types` | `academics` | CLOSED |
| 5 | Timetable | `timetable.read`, `timetable.manage` | `scheduled_sessions`, `scheduled_session_teachers`, `scheduled_session_recurrence_rules`, `scheduled_session_recurrence_rule_weekdays`, `scheduled_session_recurrence_rule_teachers`, `scheduled_session_recurrence_exceptions` | `scheduled-sessions` | `timetable` | CLOSED |
| 6 | Attendance | `attendance.read`, `attendance.record` | `attendance_records` | `attendance` | `attendance` | CLOSED |
| 7 | Assignments | `assignments.read`, `assignments.manage`, `assignments.submit` | `assignments`, `assignment_submissions` | `assignments` | `assignments` | CLOSED |
| 8 | Assessments | `assessments.read`, `assessments.manage`, `assessments.take` | `assessments`, `assessment_questions`, `assessment_question_choices`, `assessment_attempts`, `assessment_attempt_answers`, `assessment_attempt_answer_choices` | `assessments` | `assessments` | CLOSED |
| 9 | Grades | `grades.read_own`, `grades.read_authorized`, `grades.manage` | `grade_items`, `grade_entries`, `grade_entry_history` | `grades` | `grades` | CLOSED |
| 10 | Content | `content.read`, `content.manage` | `content_items`, `content_attachments` | `content` | `content` | CLOSED |
| 11 | Notifications | `notifications.read`, `notifications.manage` | `notifications`, `notification_recipients` | `notification` | `notifications` | CLOSED |

**Total**: 11 closed domains

---

## 3. REMAINING DOMAIN INVENTORY

### A. Domains with permission(s) in catalog but NO implementation

| Domain | Permission(s) | Tables | API Module | Web Feature | Classification |
|--------|---------------|--------|------------|-------------|----------------|
| **Reports** | `reports.read` | NONE | NONE | NONE | NOT IMPLEMENTED |

### B. Potential domains NOT in permission catalog

| Domain | Permission(s) | Tables | API Module | Web Feature | Classification |
|--------|---------------|--------|------------|-------------|----------------|
| Dashboard / Analytics | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Announcements | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Communications | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Audit Log / Compliance | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Platform Administration | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Imports / Data Management | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |

**Note**: None of these are in the permission catalog or referenced in any roadmap document. They are inferred from standard education platform requirements only.

---

## 4. PERMISSION-TO-DOMAIN RECONCILIATION

### 26 Permission Keys — Current Mapping

| # | Permission | Closed Domain | Status |
|---|-----------|---------------|--------|
| 1 | `users.read` | Identity / Auth | ✓ USED |
| 2 | `users.manage` | Identity / Auth | ✓ USED |
| 3 | `institutions.read` | Institutions | ✓ USED |
| 4 | `institutions.manage` | Institutions | ✓ USED |
| 5 | `memberships.read` | Memberships | ✓ USED |
| 6 | `memberships.manage` | Members | ✓ USED |
| 7 | `attendance.read` | Attendance | ✓ USED |
| 8 | `attendance.record` | Attendance | ✓ USED |
| 9 | `assignments.read` | Assignments | ✓ USED |
| 10 | `assignments.manage` | Assignments | ✓ USED |
| 11 | `assignments.submit` | Assignments | ✓ USED |
| 12 | `assessments.read` | Assessments | ✓ USED |
| 13 | `assessments.manage` | Assessments | ✓ USED |
| 14 | `assessments.take` | Assessments | ✓ USED |
| 15 | `grades.read_own` | Grades | ✓ USED |
| 16 | `grades.read_authorized` | Grades | ✓ USED |
| 17 | `grades.manage` | Grades | ✓ USED |
| 18 | `content.read` | Content | ✓ USED |
| 19 | `content.manage` | Content | ✓ USED |
| 20 | `timetable.read` | Timetable | ✓ USED |
| 21 | `timetable.manage` | Timetable | ✓ USED |
| 22 | `notifications.read` | Notifications | ✓ USED |
| 23 | `notifications.manage` | Notifications | ✓ USED |
| 24 | **`reports.read`** | **NONE** | **UNUSED — ORPHAN** |
| 25 | `academics.read` | Academic Structure | ✓ USED |
| 26 | `academics.manage` | Academic Structure | ✓ USED |

**Result**: 25 of 26 permissions are used by closed domains. 1 permission (`reports.read`) exists in the catalog and seed data but has no corresponding implementation.

### Role-Permission Mapping — `reports.read` Distribution

| Role | Has `reports.read` | Evidence |
|------|-------------------|----------|
| student | NO | seed-system-data.ts line 13–24 |
| teacher | YES | seed-system-data.ts line 41 |
| admin | YES | seed-system-data.ts line 65 |

**Implication**: Reports is expected to be a teacher/admin-facing read-only domain. No `reports.manage` permission exists — suggesting reports are generated from existing data, not user-created artifacts.

---

## 5. REPORTS — ACTUAL STATE

### Database Tables
**NONE**. No `reports*` table exists in `packages/database/src/schema/`. No migration (0000–0018) creates any reports-related table.

### API Routes / Services / Repositories
**NONE**. No `apps/api/src/modules/reports/` directory exists. No file in `apps/api/src/` contains report-related route definitions, service logic, or repository queries (grep finds only permission test assertions).

### Shared Schemas
**NONE**. No `packages/shared/src/schemas/report*.ts` file exists.

### Web Routes / Pages / Components
**NONE**. No `apps/web/src/features/reports/` directory exists. No report-related route is registered in `apps/web/src/app/App.tsx`. No report nav group exists in `AppShell.tsx`.

### Tests
**NONE**. No report-specific test files exist.

### Permission Usage
`reports.read` is referenced only in permission catalog tests (authorization-context, rbac-pipeline, me-authorization). It is seeded into teacher and admin roles but never consumed by any application code.

### Navigation
No "Reports" group appears in `AppShell.tsx` navigation.

### Classification
**NOT IMPLEMENTED** — permission constant and seed mapping only. Zero production code.

---

## 6. OTHER CANDIDATE STATES

| Candidate | Permission in Catalog | Schema Tables | API Module | Web Feature | Classification |
|-----------|----------------------|---------------|------------|-------------|----------------|
| Dashboard / Analytics | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Announcements | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Communications | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Audit Log | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Platform Admin | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Imports | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |
| Institution Customization | NONE | NONE | NONE | NONE | NOT IMPLEMENTED |

**Note**: None of these appear in any repository planning document. They are standard education platform features inferred from domain knowledge only. The repository contains zero evidence of planned implementation for any of them.

---

## 7. DEPENDENCY ANALYSIS

### Reports — Dependencies

| Dependency | Status | Notes |
|-----------|--------|-------|
| `reports.read` permission | ✓ EXISTS | Seeded in teacher + admin roles |
| Grade data (grade_items, grade_entries) | ✓ CLOSED | Grades domain fully implemented |
| Attendance data (attendance_records) | ✓ CLOSED | Attendance domain fully implemented |
| Assignment data (assignments, assignment_submissions) | ✓ CLOSED | Assignments domain fully implemented |
| Assessment data (assessments, assessment_attempts) | ✓ CLOSED | Assessments domain fully implemented |
| Content data (content_items) | ✓ CLOSED | Content domain fully implemented |
| Student enrollment data (academic_enrollments, offering_enrollments) | ✓ CLOSED | Academic Structure domain fully implemented |
| Notification channel (notifications table) | ✓ CLOSED | Notifications domain fully implemented — reports could notify on generation |
| Schema changes likely? | **YES** | Reports likely need a `report_definitions` or `report_generations` table for saved reports / generation state |
| Migration 0019 needed? | **YES** | Any new table requires 0019 |
| New permissions required? | **POSSIBLE** | `reports.manage` could be added if reports become user-configurable; currently only `reports.read` exists |
| Major coupling/risk | LOW | Reports are read-only aggregations over existing closed domains; no write-path coupling |

### Dashboard / Analytics — Dependencies

| Dependency | Status | Notes |
|-----------|--------|-------|
| Permission in catalog | ✗ MISSING | Would require new permission(s) |
| Schema changes likely? | YES | Would need dashboard/config tables |
| Migration 0019 needed? | YES | |
| Major coupling/risk | MEDIUM | Could overlap with Reports scope |

### Announcements — Dependencies

| Dependency | Status | Notes |
|-----------|--------|-------|
| Permission in catalog | ✗ MISSING | Would require new permission(s) |
| Schema changes likely? | YES | Would need announcements table |
| Migration 0019 needed? | YES | |
| Major coupling/risk | LOW | But no permission or roadmap evidence |

---

## 8. RELEASE-CRITICAL GAP ANALYSIS

### MUST HAVE BEFORE RELEASE

| Gap | Reason | Priority |
|-----|--------|----------|
| **Reports** | Core education platform expectation. Teachers need grade summaries, attendance reports, assessment analytics. Admins need enrollment reports, performance dashboards. A school management platform without reporting is not commercially viable. `reports.read` permission already exists — this is clearly a planned domain. | **BLOCKING** |

### VALUABLE LATER

| Gap | Reason | Priority |
|-----|--------|----------|
| Dashboard / Analytics | Could be a subset of Reports or a separate domain | Post-release |
| Announcements | Useful but not core to education delivery | Post-release |
| Communications | Useful but email/SMS integration is complex | Post-release |
| Audit Log | Compliance feature, important for enterprise | Post-release |
| Platform Administration | Super-admin features | Post-release |
| Imports / Data Management | Onboarding efficiency | Post-release |

### Assessment

Reports is the **only** remaining MUST HAVE gap. The platform has 11 closed domains covering all core academic operations (identity, structure, scheduling, attendance, assignments, assessments, grades, content, notifications). The missing piece is **readable aggregation** of this data into reports. Without it, teachers and admins have data but no way to consume it in summary form.

---

## 9. RANKED NEXT-DOMAIN TABLE

| RANK | DOMAIN | CURRENT STATE | WHY NOW | DEPENDENCIES | MIGRATION LIKELY? | RECOMMENDATION |
|------|--------|---------------|---------|--------------|-------------------|----------------|
| **1** | **Reports** | NOT IMPLEMENTED — permission `reports.read` exists in catalog and seed (teacher + admin), zero production code | Only remaining permission with no corresponding domain; core commercial requirement; all upstream data domains are closed | All 10 data domains closed; `reports.read` permission ready; `reports.manage` may be needed | YES (0019) | **NEXT TARGET** |
| 2 | Dashboard / Analytics | NOT IMPLEMENTED — no permission, no code | Could subsume Reports scope; but no permission or roadmap evidence | Reports domain (or independent) | YES | Post-Reports evaluation |
| 3 | Announcements | NOT IMPLEMENTED — no permission, no code | Teacher-to-student communication channel | Notifications domain could support delivery | YES | Post-Reports |
| 4 | Audit Log | NOT IMPLEMENTED — no permission, no code | Enterprise compliance requirement | All write domains | YES | Post-release |
| 5 | Platform Admin | NOT IMPLEMENTED — no permission, no code | Super-admin operations | Users, Institutions | YES | Post-release |

---

## 10. MIGRATION POSITION

**Current latest migration**: `0018_notifications.sql`
**0019**: ABSENT
**Status**: 0019 is the next available migration position

Reports will likely require schema changes (report definitions table, generation state table, or similar). Migration 0019 should be created for the Reports domain when implementation begins.

**Do NOT create 0019 during this audit.**

---

## 11. RECOMMENDED NEXT TARGET

Based on repository evidence:

- `reports.read` is the **only** permission in the 26-key catalog without a corresponding closed domain
- It is seeded into **teacher** and **admin** roles (2 of 3 roles)
- It is referenced in 3 integration test files (authorization-context, rbac-pipeline, me-authorization) — proving it was intentionally placed in the catalog
- All 10 upstream data domains (grades, attendance, assignments, assessments, content, enrollments, etc.) are closed
- No other candidate has any repository evidence (no permissions, no schema, no code, no roadmap references)
- A school management platform **must** have reporting to be commercially viable

---

## 12. BLOCKERS / UNCERTAINTIES

### Blockers
NONE. All dependencies for Reports are satisfied. The permission exists, all data sources are closed, and the architecture supports the addition.

### Uncertainties

| Uncertainty | Impact | Mitigation |
|-------------|--------|------------|
| No formal roadmap document exists | Cannot verify intended report types | Define report scope in PLAN phase |
| `reports.manage` permission does not exist | Reports may be read-only initially | PLAN phase determines whether user-configurable reports are in scope |
| No schema design precedent for reports | Table design requires architectural decision | PLAN phase handles schema design |
| Reports scope is undefined | Could be simple (pre-built queries) or complex (configurable report builder) | PLAN phase freezes scope |

---

## 13. FINAL AUDIT VERDICT

**POST-NOTIFICATIONS ROADMAP AUDIT:**
**VALIDATED / CLOSED**

**CURRENT BASELINE:**
DB 252
API 1218
WEB 1127
TOTAL 2597

**LATEST MIGRATION:**
0018

**0019:**
ABSENT

**NO OFFICIAL BUILD NUMBER ASSIGNED**

**CLOSED DOMAINS:**
11 (Identity, Institutions, Memberships, Academic Structure, Timetable, Attendance, Assignments, Assessments, Grades, Content, Notifications)

**ORPHAN PERMISSIONS:**
1 (`reports.read` — seeded in teacher + admin, no implementation)

**NEXT APPROVED TARGET:**
Reports

**NEXT WORKFLOW:**
PLAN

---

READY FOR POST-NOTIFICATIONS ROADMAP REVIEW
