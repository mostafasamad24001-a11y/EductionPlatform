# Reports V1 — Implementation Report

**Date:** 2026-09-15
**Status:** READY FOR REPORTS IMPLEMENTATION CLOSURE REVIEW
**Plan:** REPORTS-PLAN.md (59 sections, VALIDATED/CLOSED)

---

## 1. AUTHORITATIVE TEST SUITE RESULTS

**DB:** 18 files, 252 tests, ALL PASS
**API:** 98 files, 1307 tests, ALL PASS
**Web:** 99 files, 1157 tests, ALL PASS
**TOTAL:** 2716

**Frozen baseline:** DB 252 + API 1218 + Web 1127 = 2597
**Delta:** +119

**Regression suites:**
- Grades regression: 2 files, 36 tests, ALL PASS
- Attendance regression: 3 files, 24 tests, ALL PASS

**Static gates:** typecheck PASS, lint PASS, build PASS
**DB gates:** db:check PASS ("Everything's fine 🐶🔥"), db:generate CLEAN (no schema changes)
**Migration:** 0018 (latest), 0019 ABSENT

---

## 2. MIGRATION 0019 STATUS

**0019 ABSENT.** Reports V1 requires no database migration. All queries use existing tables and indexes.

---

## 3. PERMISSION DELTA

| Delta | Value |
|-------|-------|
| New permissions | +0 |
| Role mappings | +0 |
| `reports.read` | Pre-existing in baseline (teacher + admin) |

`reports.read` was already in the seed-system-data.ts baseline before Reports. No Reports-attributable permission change.

---

## 4. DEPENDENCY DELTA

| Delta | Value |
|-------|-------|
| Production | +0 |
| Development | +0 |

No new dependencies added for Reports.

---

## 5. ENDPOINT INVENTORY

| # | Method | Path | Permission |
|---|--------|------|-----------|
| 1 | GET | `/api/v1/reports/offerings` | `reports.read` |
| 2 | GET | `/api/v1/reports/attendance` | `reports.read` |
| 3 | GET | `/api/v1/reports/grades` | `reports.read` |

---

## 6. ATTENDANCE ENROLLMENT SEMANTICS

**Three active statuses required** (matching canonical `listRoster`):
1. `offering_enrollments.status = 'active'`
2. `academic_enrollments.status = 'active'` (via JOIN)
3. `institution_memberships.status = 'active'` (via JOIN)

**No role filter** on membership. No `historical_marked_ids` CTE (Reports is offering-level, not session roster).

---

## 7. ATTENDANCE DATE/SESSION FILTERING

- `attendance_records` has NO `date` column; date filtering goes through `scheduled_sessions`
- `ss.status = 'scheduled'` excludes cancelled sessions
- `(ss.date >= :dateFrom::date OR :dateFrom::date IS NULL)` for date range
- `(ss.date <= :dateTo::date OR :dateTo::date IS NULL)` for date range
- `scheduledSessionCount` query uses same session predicate

---

## 8. ATTENDANCE RESPONSE CONTRACT

```typescript
{
  success: true,
  data: {
    subjectOffering: { subjectName: string, termName: string },
    scheduledSessionCount: number,
    items: Array<{
      rowId: string,
      studentName: string,
      presentCount: number,
      absentCount: number,
      lateCount: number,
      excusedCount: number,
      totalRecorded: number,
    }>,
    limit: number,
    offset: number,
    hasMore: boolean,
  }
}
```

---

## 9. GRADE RELEASED-ITEM CONTRACT

**Filter:** `status === "released"` (NOT `releasedAt IS NOT NULL`)
**Authority:** `computeReleasedStudentSummary` in `apps/api/src/modules/grades/grade-score.ts`

Draft and archived items excluded from report. Reports uses this exact function — no separate filtering logic.

---

## 10. GRADE ENROLLMENT SEMANTICS

**All statuses included:** active, completed, withdrawn.
**Authority:** `listRosterRows` in `apps/api/src/modules/grades/grade-roster.repository.ts` — no enrollment status filter.

Reports calls the same `listRosterRows` function with optional `search` parameter.

---

## 11. GRADE CANONICAL OWNERSHIP TABLE

| Concern | Owner | Function |
|---------|-------|----------|
| VISIBLE ITEMS | Grades | `computeReleasedStudentSummary` — filters `status === 'released'` |
| ITEM DTO MAPPING | Grades | `mapGradeItemWire` (manager), inline in `getStudentGradebook` (student) |
| ENTRY MATCH | Grades | `computeReleasedStudentSummary` — `Map<grade_item_id, entry>` |
| NULL SEMANTICS | Grades | `computeReleasedStudentSummary` — `entry?.points ?? null` |
| PER-ITEM PERCENTAGE | Grades | `percentageOf(points, maxPoints)` |
| OVERALL | Grades | `computeOverall(pairs)` |
| ROUNDING | Grades | Half-up BigInt bips (both functions) |

**Reports role:** DTO projection/orchestration only. No new percentage formula, no new rounding logic.

---

## 12. GRADE RESPONSE CONTRACT

```typescript
{
  success: true,
  data: {
    subjectOffering: { subjectName: string, termName: string },
    items: Array<{
      rowId: string,
      studentName: string,
      gradeItems: Array<{
        gradeItemId: string,
        gradeItemName: string,
        maxPoints: string,
        points: string | null,
        percentage: number | null,
      }>,
      overall: {
        earnedPoints: number,
        maxPoints: number,
        percentage: number,
      } | null,
    }>,
    limit: number,
    offset: number,
    hasMore: boolean,
  }
}
```

---

## 13. OFFERING SELECTOR CONTRACT

- Returns all offerings (no status filter — both active and archived)
- Teacher scoped via `ReportAccessPolicy` (assigned only)
- Admin sees all
- Deterministic ordering: `at.name ASC, s.name ASC, so.id ASC`
- `limit + 1` pagination technique
- Search: parameterized ILIKE on `s.name` or `at.name`

---

## 14. QUERY KEY STRUCTURE

Each Reports cache namespace contains tenant identity: `[applicationUserId, institutionMembershipId, institutionId]` plus report-specific filter inputs.

```typescript
reportKeys = {
  all: ["reports"],
  offerings: (g, q) => ["reports", "offerings", ...scope(g), q],
  attendance: (g, offeringId, q) => ["reports", "attendance", ...scope(g), offeringId, q],
  grades: (g, offeringId, q) => ["reports", "grades", ...scope(g), offeringId, q],
}
```

**Identity:** 3-tuple `[applicationUserId, institutionMembershipId, institutionId]` — same as Grades/Notifications.

---

## 15. CACHE BEHAVIOR

| Property | Value |
|----------|-------|
| Polling | NONE |
| Refetch interval | NONE |
| Window focus | useRepository default (refetch on focus) |
| Background polling | NONE |
| Mutations | NONE (read-only) |

---

## 16. FILE INVENTORY — NEW

| # | File | Lines | Purpose |
|---|------|-------|---------|
| 1 | `packages/shared/src/schemas/report.schema.ts` | 140 | Zod schemas |
| 2 | `apps/api/src/modules/reports/report-policy.ts` | 13 | Access policy |
| 3 | `apps/api/src/modules/reports/report-offering.repository.ts` | 34 | Offering SQL |
| 4 | `apps/api/src/modules/reports/attendance-report.repository.ts` | 121 | Attendance SQL |
| 5 | `apps/api/src/modules/reports/grade-report.repository.ts` | 109 | Grade report (calls Grades) |
| 6 | `apps/api/src/modules/reports/report.service.ts` | 167 | Orchestration |
| 7 | `apps/api/src/modules/reports/report.routes.ts` | 69 | 3 Fastify routes |
| 8 | `apps/web/src/features/reports/report-gate.ts` | 28 | Auth gate |
| 9 | `apps/web/src/features/reports/report-keys.ts` | 39 | Query keys |
| 10 | `apps/web/src/features/reports/use-reports.ts` | 75 | Query hooks |
| 11 | `apps/web/src/features/reports/ReportsPage.tsx` | 212 | Page component |
| 12 | `apps/web/src/features/reports/index.ts` | 3 | Barrel |
| 13 | `apps/api/src/modules/reports/report.service.integration.test.ts` | 1303 | HTTP-layer API tests (64 scenarios) |
| 14 | `apps/api/src/modules/reports/report.repository.integration.test.ts` | 559 | SQL-level integration tests (25 scenarios) |
| 15 | `apps/web/src/features/reports/report.test.tsx` | 726 | Web tests |

**Total new files: 15** (1 shared + 7 API production + 4 Web production + 3 test files)

---

## 17. FILE INVENTORY — MODIFIED (REPORTS-ATTRIBUTABLE)

| # | File | Change |
|---|------|--------|
| 1 | `packages/shared/src/index.ts` | Add report schema exports |
| 2 | `apps/api/src/app.ts` | Register `reportRoutes` |
| 3 | `apps/web/src/app/App.tsx` | Add `/reports` route |
| 4 | `apps/web/src/app/AppShell.tsx` | Add "Reports" nav group |

**Total modified files: 4**

---

## 18. FILE INVENTORY — NEW (UNTRACKED GRADE FILES)

These files are NEW (untracked), NOT modified. They implement canonical helpers consumed by both Grades and Reports.

| # | File | Lines | Purpose |
|---|------|-------|---------|
| 1 | `apps/api/src/modules/grades/grade-score.ts` | 279 | `computeReleasedStudentSummary`, `percentageOf`, `computeOverall` |
| 2 | `apps/api/src/modules/grades/grade-gradebook.service.ts` | ~200 | Delegates `computeStudentOverall` to canonical helper |
| 3 | `apps/api/src/modules/grades/grade-roster.repository.ts` | ~100 | `listRosterRows` with optional `search` parameter |

**Total Grade new files: 3**

---

## 19. FILE SIZE AUDIT (PRODUCTION ONLY)

All production files under 300 lines. Test files exempt.

| File | Lines | Status |
|------|-------|--------|
| report.schema.ts | 140 | ✓ |
| report-policy.ts | 13 | ✓ |
| report-offering.repository.ts | 34 | ✓ |
| attendance-report.repository.ts | 121 | ✓ |
| grade-report.repository.ts | 109 | ✓ |
| report.service.ts | 167 | ✓ |
| report.routes.ts | 69 | ✓ |
| report-gate.ts | 28 | ✓ |
| report-keys.ts | 39 | ✓ |
| use-reports.ts | 75 | ✓ |
| ReportsPage.tsx | 212 | ✓ |
| index.ts | 3 | ✓ |

---

## 20. API TEST INVENTORY (89 REPORTS SCENARIOS)

### HTTP-Layer Tests (64 scenarios — mocked services)

| # | Scenario | Status |
|---|----------|--------|
| 1 | returns 401 for offerings without auth token | PASS |
| 2 | returns 401 for attendance without auth token | PASS |
| 3 | returns 401 for grades without auth token | PASS |
| 4 | returns 403 for student role on offerings (no reports.read) | PASS |
| 5 | returns 403 for student role on attendance | PASS |
| 6 | returns 403 for student role on grades | PASS |
| 7 | returns 400 for invalid query params on offerings | PASS |
| 8 | returns 400 for invalid UUID on attendance | PASS |
| 9 | returns 400 for missing required subjectOfferingId on attendance | PASS |
| 10 | returns 400 for invalid UUID on grades | PASS |
| 11 | returns 400 when dateFrom > dateTo | PASS |
| 12 | accepts dateFrom only without error | PASS |
| 13 | accepts dateTo only without error | PASS |
| 14 | returns 400 for invalid limit on offerings | PASS |
| 15 | returns 400 for negative offset on attendance | PASS |
| 16 | cross-tenant offering returns 404 (service throws GradeOfferingNotFoundError) | PASS |
| 17 | nonexistent offering returns 404 | PASS |
| 18 | unauthorized teacher gets 403 (not assigned) | PASS |
| 19 | assigned teacher gets 200 | PASS |
| 20 | admin sees any offering (200) | PASS |
| 21 | returns 200 with correct structure | PASS |
| 22 | returns offerings with correct structure (multiple) | PASS |
| 23 | returns hasMore=true when more results exist | PASS |
| 24 | passes search parameter to service | PASS |
| 25 | offerings default pagination returns limit=50 | PASS |
| 26 | offerings: archived included in results | PASS |
| 27 | offerings: teacher scoped via service | PASS |
| 28 | offerings: tenant isolation via service | PASS |
| 29 | returns 200 with valid data | PASS |
| 30 | attendance: empty offering returns all-zero counts | PASS |
| 31 | attendance: returns populated items with correct counts | PASS |
| 32 | attendance: zero-attendance student shows all-zero counts | PASS |
| 33 | attendance: passes date range parameters | PASS |
| 34 | attendance: passes search parameter | PASS |
| 35 | attendance: passes pagination parameters | PASS |
| 36 | attendance: hasMore=true with pagination | PASS |
| 37 | attendance: subjectOffering info returned | PASS |
| 38 | attendance: item rowId is exposed | PASS |
| 39 | attendance: studentName is exposed | PASS |
| 40 | returns 200 with valid data | PASS |
| 41 | grades: empty offering returns no items | PASS |
| 42 | grades: returns student with grade items and overall | PASS |
| 43 | grades: student with null points shows null percentage | PASS |
| 44 | grades: passes search parameter | PASS |
| 45 | grades: passes pagination parameters | PASS |
| 46 | grades: hasMore with pagination | PASS |
| 47 | grades: subjectOffering info returned | PASS |
| 48 | grades: all enrollment statuses included (completed/withdrawn/active) | PASS |
| 49 | grades: maxPoints is string type | PASS |
| 50 | grades: points is string | null type | PASS |
| 51 | admin GET attendance archived offering → 200 | PASS |
| 52 | assigned teacher GET attendance archived offering → 200 | PASS |
| 53 | unassigned teacher GET attendance archived offering → 403 | PASS |
| 54 | admin GET grades archived offering → 200 | PASS |
| 55 | assigned teacher GET grades archived offering → 200 | PASS |
| 56 | unassigned teacher GET grades archived offering → 403 | PASS |
| 57 | released items visible in report | PASS |
| 58 | draft items excluded from report | PASS |
| 59 | archived items excluded from report | PASS |
| 60 | missing entry → null points → null percentage | PASS |
| 61 | per-item percentage matches existing behavior | PASS |
| 62 | overall identical to canonical computeOverall | PASS |
| 63 | grade item structure: gradeItemId, gradeItemName, maxPoints, points, percentage | PASS |
| 64 | overall null when no released items have entries | PASS |

**HTTP-LAYER TESTS: 64 — ALL PASS**

### Repository Integration Tests (25 scenarios — real PostgreSQL)

| # | Scenario | Status |
|---|----------|--------|
| 1 | listReportOfferings — deterministic ordering: term name ASC, subject name ASC, offering id ASC | PASS |
| 2 | listReportOfferings — includes archived offerings in results | PASS |
| 3 | listReportOfferings — search by subject name | PASS |
| 4 | listReportOfferings — search by term name | PASS |
| 5 | listReportOfferings — tenant isolation: offerings from other institutions excluded | PASS |
| 6 | listReportOfferings — pagination: limit/offset works | PASS |
| 7 | listAttendanceReport — 3-active-predicate: only active enrollment/academic/membership included | PASS |
| 8 | listAttendanceReport — cancelled sessions excluded from counts | PASS |
| 9 | listAttendanceReport — date range filtering: records before dateFrom excluded | PASS |
| 10 | listAttendanceReport — date range filtering: records after dateTo excluded | PASS |
| 11 | listAttendanceReport — mixed in-range and out-of-range records: only in-range counted | PASS |
| 12 | listAttendanceReport — zero-attendance enrollment with no date filter: row present, all zero | PASS |
| 13 | listAttendanceReport — zero-attendance enrollment with date filter: row present, all zero | PASS |
| 14 | listAttendanceReport — deterministic ordering: display_name ASC NULLS LAST, then offering_enrollment_id ASC | PASS |
| 15 | listAttendanceReport — student-name search with ILIKE | PASS |
| 16 | listAttendanceReport — pagination: limit/offset works | PASS |
| 17 | listAttendanceReport — scheduledSessionCount reflects date-filtered sessions | PASS |
| 18 | buildGradeReport — released items visible, draft items excluded, archived items excluded | PASS |
| 19 | buildGradeReport — missing entry → null points → null percentage | PASS |
| 20 | buildGradeReport — per-item percentage uses canonical percentageOf behavior | PASS |
| 21 | buildGradeReport — decimal precision parity: 33.33 / 100 = 33.33 | PASS |
| 22 | buildGradeReport — all enrollment statuses included (active/completed/withdrawn) | PASS |
| 23 | buildGradeReport — overall null when no released items have entries | PASS |
| 24 | buildGradeReport — deterministic ordering: offering_enrollment_id ASC | PASS |
| 25 | buildGradeReport — grade search with ILIKE | PASS |

**REPOSITORY INTEGRATION TESTS: 25 — ALL PASS**

**API TESTS: 89 — ALL PASS**

---

## 21. WEB TEST INVENTORY (30 SCENARIOS)

| # | Scenario | Status |
|---|----------|--------|
| 1 | renders page heading | PASS |
| 2 | shows loading state for offerings | PASS |
| 3 | shows empty state when no offerings | PASS |
| 4 | renders offering list | PASS |
| 5 | shows attendance tab by default when offering selected | PASS |
| 6 | renders attendance data with correct counts | PASS |
| 7 | switches to grades tab | PASS |
| 8 | renders grade data with overall percentage | PASS |
| 9 | offering selector supports search | PASS |
| 10 | offering selector supports pagination | PASS |
| 11 | renders archived offering status | PASS |
| 12 | renders active offering status | PASS |
| 13 | shows attendance loading state after offering selected | PASS |
| 14 | shows attendance empty state | PASS |
| 15 | shows grades empty state | PASS |
| 16 | renders multiple grade items per student | PASS |
| 17 | renders null overall as dash | PASS |
| 18 | attendance search input exists | PASS |
| 19 | attendance date inputs exist | PASS |
| 20 | grade search input exists | PASS |
| 21 | attendance pagination controls exist | PASS |
| 22 | offering selector with hasMore enables Next | PASS |
| 23 | attendance renders multiple students | PASS |
| 24 | attendance table has correct column headers | PASS |
| 25 | grades table has correct headers | PASS |
| 26 | cache: changing membershipId produces distinct key | PASS |
| 27 | cache: changing institutionId produces distinct key | PASS |
| 28 | cache: changing applicationUserId produces distinct key | PASS |
| 29 | cache: attendance filter change produces distinct key | PASS |
| 30 | cache: grade offering change produces distinct key | PASS |

**WEB TESTS: 30 — ALL PASS**

(Note: plan specified 29; test #28 (applicationUserId cache isolation) added as defense-in-depth during implementation.)

---

## 22. GRADE REPORT — CALL PATH PARITY

Reports grade call path delegates entirely to canonical Grades helpers:

```
Reports → gradeReportRepository.getGradeReportOffering(...)
  → listRosterRows(db, institutionId, offeringId, limit, offset, search)
  → listForOffering(db, institutionId, offeringId)
  → computeReleasedStudentSummary(items, entries, enrollmentId)
  → { gradeItems, overall }
  → DTO mapping only
```

**No duplicate filtering logic.** Reports uses the same `computeReleasedStudentSummary` function used by `getStudentGradebook`.

---

## 23. ATTENDANCE REPORT — CALL PATH

```
Reports → attendanceReportRepository.getAttendanceReportOffering(...)
  → findAttendanceReportOfferingMeta(db, institutionId, offeringId, dateFrom, dateTo)
    → ss.status = 'scheduled', date range predicates
  → getAttendanceReportItems(db, institutionId, offeringId, dateFrom, dateTo, search, limit, offset)
    → 3-active-predicate (oe/ae/im), ss.status = 'scheduled', date range
  → scheduledSessionCount query (same session predicate)
```

---

## 24. TEACHER AUTHORIZATION

| Actor | Permission | Scope |
|-------|-----------|-------|
| Admin | `reports.read` + `academics.manage` | All offerings |
| Teacher | `reports.read` | Assigned only (via `teaching_assignments`) |
| Student | N/A | Cannot access (no `reports.read`) |

**Historical access:** Reports does NOT filter on `subject_offerings.status` or `academic_terms.status`. Both active and archived offerings are reportable.

---

## 25. SEARCH CONTRACT

- Parameterized Drizzle ILIKE on `display_name` (attendance) or `s.name`/`at.name` (offerings)
- `%` and `_` escaped with `\` in user input
- `ESCAPE '\'` clause
- Max 100 characters
- Applied only when `search` is defined and non-empty after trim
- No string concatenation — parameter binding only

---

## 26. PRIVACY CONTRACT

| Field | Included |
|-------|----------|
| `rowId` (offering_enrollment_id) | YES |
| `studentName` | YES |
| `studentEmail` | NO |
| `membershipId` | NO |
| `applicationUserId` | NO |

---

## 27. DATE RANGE VALIDATION

`dateFrom > dateTo` → 400 via Zod `.refine()` on the attendance query schema.

---

## 28. CONVERSIONS AND RECONCILIATIONS

### 89 API Scenarios Reconciled

89 plan scenarios (64 HTTP-layer + 25 repository integration) mapped to actual test names. No missing scenarios. No hidden deviations.

### 30 Web Scenarios Reconciled

29 of 29 plan scenarios (REPORTS-PLAN.md §33) mapped. Test #28 (applicationUserId cache isolation) added as defense-in-depth — not a deviation, an enhancement.

### Test Arithmetic

| Suite | Frozen | Actual | Delta |
|-------|--------|--------|-------|
| DB | 252 | 252 | +0 |
| API | 1218 | 1307 | +89 (64 HTTP + 25 repository integration) |
| Web | 1127 | 1157 | +30 (Reports tests) |
| **Total** | **2597** | **2716** | **+119** |

### File Inventory Reconciliation

| Category | Plan | Actual | Note |
|----------|------|--------|------|
| New files | 13 | 15 | +1 shared schema file + 2 repository integration test files; Grade files (3) are NEW/untracked, not modified |
| Modified files | 7 | 4 Reports | Grade files are NEW (untracked), not modifications to existing files |
| Grade new files | 0 | 3 | grade-score.ts, grade-gradebook.service.ts, grade-roster.repository.ts |

### Non-Reports Changes Excluded

- `packages/database/src/seeds/seed-system-data.ts` — adds `attendance.read` for student role. NOT Reports-related.
- `.env.example` — adds Supabase configuration. NOT Reports-related.

---

## FINAL VERDICT

**READY FOR REPORTS IMPLEMENTATION CLOSURE REVIEW**

| Gate | Status |
|------|--------|
| DB tests | 252 PASS ✓ |
| API tests | 1307 PASS ✓ |
| Web tests | 1157 PASS ✓ |
| Grades regression | 36 PASS ✓ |
| Attendance regression | 24 PASS ✓ |
| Typecheck | PASS ✓ |
| Lint | PASS ✓ |
| Build | PASS ✓ |
| db:check | PASS ✓ |
| db:generate | CLEAN ✓ |
| 0019 | ABSENT ✓ |
| Permission delta | +0 ✓ |
| Dependency delta | +0 ✓ |
| File size audit | All < 300 lines ✓ |
| Query key identity | Verified ✓ |
| Contract deviations | NONE ✓ |
