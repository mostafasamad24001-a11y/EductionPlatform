# REPORTS V1 — IMPLEMENTATION PLAN

> **Status**: NOT YET VALIDATED — PENDING REVIEW
> **Type**: PLAN ONLY — DO NOT IMPLEMENT
> **Date**: 2026-09-15
> **Authority**: Repository inspection + EXPLAIN evidence — all decisions sourced from actual codebase

---

## 1. REPORTS CURRENT-STATE EVIDENCE

| Artifact | State | Evidence |
|----------|-------|----------|
| `reports.read` permission | EXISTS | `packages/shared/src/schemas/permissions.schema.ts:34` |
| `reports.manage` permission | DOES NOT EXIST | Not in catalog |
| Seed: teacher `reports.read` | EXISTS | `packages/database/src/seeds/seed-system-data.ts:41` |
| Seed: admin `reports.read` | EXISTS | `packages/database/src/seeds/seed-system-data.ts:65` |
| Seed: student `reports.read` | DOES NOT EXIST | Not in student role |
| Database tables | NONE | No `reports*` table |
| API module | NONE | No `apps/api/src/modules/reports/` |
| Shared schemas | NONE | No `packages/shared/src/schemas/report*.ts` |
| Web feature | NONE | No `apps/web/src/features/reports/` |
| Tests | NONE | No report-specific tests |

**Permission count**: 26. `reports.read` is the ONLY orphan permission.

---

## 2. FINAL V1 REPORT TYPES

| # | Report | Purpose |
|---|--------|---------|
| 1 | **Attendance Report** | Per-student attendance factual counts |
| 2 | **Grade Report** | Per-student grade summary |

**Student Academic Summary**: DEFERRED TO V2.
**Cross-offering aggregation**: OUT OF SCOPE FOR V1.

---

## 3. ATTENDANCE ROSTER ELIGIBILITY CONTRACT

### Canonical Attendance Roster Predicates (Evidence)

Source: `apps/api/src/modules/attendance/attendance.repository.ts:70-76` — `listRoster` CTE `current_enrollment_ids`:

```sql
WHERE oe.institution_id = $1
  AND oe.subject_offering_id = $2
  AND oe.status = 'active'
  AND ae.status = 'active'
  AND im.status = 'active'
```

**Three active statuses required**:
1. `offering_enrollments.status = 'active'`
2. `academic_enrollments.status = 'active'` (requires JOIN to `academic_enrollments`)
3. `institution_memberships.status = 'active'`

**No role filter** — the canonical roster does not filter on membership role.

### Reports Attendance Eligibility

Reports follows the canonical Attendance eligibility exactly. The Reports query applies the same three-predicate check:

```sql
oe.status = 'active'
AND ae.status = 'active'
AND im.status = 'active'
```

Plus a JOIN to `academic_enrollments ae ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id`.

**Reports does NOT include the `historical_marked_ids` CTE** — that CTE exists for session-level attendance marking (showing students who were historically marked even if no longer enrolled). Reports is an offering-level summary, not a session roster.

---

## 4. ATTENDANCE SQL/JOIN CONTRACT

### Schema Verified

`attendance_records` has **NO `date` column**. Date filtering goes through `scheduled_sessions`.

### FK Verified

Composite FK: `(institution_id, subject_offering_id, scheduled_session_id)` → `(institution_id, subject_offering_id, id)`. JOIN includes `ss.subject_offering_id = ar.subject_offering_id`.

### Exact Join Chain

```sql
offering_enrollments oe
JOIN academic_enrollments ae
  ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id
JOIN institution_memberships im
  ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
JOIN application_users u ON u.id = im.user_id
LEFT JOIN attendance_records ar
  ON ar.institution_id = oe.institution_id
 AND ar.subject_offering_id = oe.subject_offering_id
 AND ar.offering_enrollment_id = oe.id
LEFT JOIN scheduled_sessions ss
  ON ss.institution_id = ar.institution_id
 AND ss.subject_offering_id = ar.subject_offering_id
 AND ss.id = ar.scheduled_session_id
 AND ss.status = 'scheduled'
 AND (ss.date >= :dateFrom::date OR :dateFrom::date IS NULL)
 AND (ss.date <= :dateTo::date OR :dateTo::date IS NULL)
WHERE oe.institution_id = :institutionId
  AND oe.subject_offering_id = :subjectOfferingId
  AND oe.status = 'active'
  AND ae.status = 'active'
  AND im.status = 'active'
  [AND u.display_name ILIKE :searchPattern ESCAPE '\'']
GROUP BY u.display_name, oe.id
ORDER BY u.display_name ASC NULLS LAST, oe.id ASC
LIMIT :limitPlusOne OFFSET :offset
```

### Session Count (Offering-Level)

```sql
SELECT COUNT(DISTINCT ss.id) AS "scheduledSessionCount"
FROM scheduled_sessions ss
WHERE ss.institution_id = :institutionId
  AND ss.subject_offering_id = :subjectOfferingId
  AND ss.status = 'scheduled'
  [AND ss.date >= :dateFrom::date]
  [AND ss.date <= :dateTo::date]
```

### Exact Attendance Aggregate Query

```sql
SELECT
  u.display_name AS "studentName",
  oe.id AS "rowId",
  COUNT(ar.id) FILTER (WHERE ss.id IS NOT NULL AND ar.status = 'present')  AS "presentCount",
  COUNT(ar.id) FILTER (WHERE ss.id IS NOT NULL AND ar.status = 'absent')   AS "absentCount",
  COUNT(ar.id) FILTER (WHERE ss.id IS NOT NULL AND ar.status = 'late')     AS "lateCount",
  COUNT(ar.id) FILTER (WHERE ss.id IS NOT NULL AND ar.status = 'excused')  AS "excusedCount",
  COUNT(ar.id) FILTER (WHERE ss.id IS NOT NULL)                             AS "totalRecorded"
FROM offering_enrollments oe
JOIN academic_enrollments ae
  ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id
JOIN institution_memberships im
  ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
JOIN application_users u ON u.id = im.user_id
LEFT JOIN attendance_records ar
  ON ar.institution_id = oe.institution_id
 AND ar.subject_offering_id = oe.subject_offering_id
 AND ar.offering_enrollment_id = oe.id
LEFT JOIN scheduled_sessions ss
  ON ss.institution_id = ar.institution_id
 AND ss.subject_offering_id = ar.subject_offering_id
 AND ss.id = ar.scheduled_session_id
 AND ss.status = 'scheduled'
 AND (ss.date >= :dateFrom::date OR :dateFrom::date IS NULL)
 AND (ss.date <= :dateTo::date OR :dateTo::date IS NULL)
WHERE oe.institution_id = :institutionId
  AND oe.subject_offering_id = :subjectOfferingId
  AND oe.status = 'active'
  AND ae.status = 'active'
  AND im.status = 'active'
  [AND u.display_name ILIKE :searchPattern ESCAPE '\'']
GROUP BY u.display_name, oe.id
ORDER BY u.display_name ASC NULLS LAST, oe.id ASC
LIMIT :limitPlusOne OFFSET :offset
```

### Attendance Filter Proof

| Scenario | ar.id | ss.id | FILTER (WHERE ss.id IS NOT NULL ...) | Row? |
|----------|-------|-------|--------------------------------------|------|
| Zero records, no date | NULL | NULL | 0 | YES |
| Zero records, date filter | NULL | NULL | 0 | YES |
| Record, session in range | non-NULL | non-NULL | counted | YES |
| Record, session outside range | non-NULL | NULL | 0 | YES |
| Record, cancelled session | non-NULL | NULL | 0 | YES |

---

## 5. ATTENDANCE RESPONSE CONTRACT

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

## 6. ATTENDANCE FILTER CONTRACT

| Parameter | Type | Default | Max | Required |
|-----------|------|---------|-----|----------|
| `subjectOfferingId` | UUID | — | — | YES |
| `dateFrom` | date string | (none) | — | NO |
| `dateTo` | date string | (none) | — | NO |
| `search` | string | (none) | 100 | NO |
| `limit` | integer | 20 | 100 | NO |
| `offset` | integer | 0 | — | NO |

**Search contract**:
- Omitted or empty after trim → no predicate
- Max length: 100 characters
- Matching: case-insensitive `ILIKE` on `u.display_name`
- Wildcards: `%` and `_` in user input escaped with `\`
- Parameter binding only — no string concatenation

---

## 7. ENROLLMENT STATUS TABLE

### Attendance Report

| Status | Included | Authority |
|--------|----------|-----------|
| `active` | YES | Canonical `listRoster` CTE |
| `completed` | NO | CTE excludes |
| `withdrawn` | NO | CTE excludes |

### Grade Report

| Status | Included | Authority |
|--------|----------|-----------|
| `active` | YES | `listRosterRows` — no enrollment filter |
| `completed` | YES | Same — all statuses |
| `withdrawn` | YES | Same — all statuses |

---

## 8. HISTORICAL ACCESS CONTRACT

Reports does NOT filter on `subject_offerings.status` or `academic_terms.status`. Both active and archived offerings are reportable. `teaching_assignments` has no lifecycle — teacher access persists until deleted.

---

## 9. GRADE CANONICAL OWNERSHIP TABLE

### Existing Functions (Evidence)

| Function | Location | Visibility | Owns |
|----------|----------|------------|------|
| `computeReleasedStudentSummary` | `grade-score.ts` (NEW) | EXPORTED | Released-item filtering, entry matching, null semantics, per-item percentage, overall |
| `percentageOf(points, maxPoints)` | `grade-score.ts:217` | EXPORTED | Per-item percentage formula (half-up, clamped to 100) |
| `computeOverall(entries)` | `grade-score.ts:151` | EXPORTED | Overall percentage (half-up) |
| `dbGradeToNumber(dbValue)` | `grade-score.ts:132` | EXPORTED | DB string → number conversion |
| `mapGradeItemWire(row, title)` | `grade-score.ts:188` | EXPORTED | Manager item DTO mapping |
| `mapGradeEntryWire(row)` | `grade-score.ts:176` | EXPORTED | Manager entry DTO mapping |
| `computeStudentOverall(items, entries)` | `grade-gradebook.service.ts:225` | PRIVATE | Delegates to `computeReleasedStudentSummary` |
| `getStudentGradebook(...)` | `grade-gradebook.service.ts:163` | EXPORTED | Student view — uses `percentageOf` per-item |

### Frozen Ownership

| Concern | Owner | Function |
|---------|-------|----------|
| GRADE VISIBLE ITEMS OWNER | Grades | `computeReleasedStudentSummary` — filters `status === 'released'` |
| GRADE ITEM DTO MAPPING OWNER | Grades | `mapGradeItemWire` (manager), inline in `getStudentGradebook` (student) |
| GRADE ENTRY MATCH OWNER | Grades | `computeReleasedStudentSummary` — `Map<grade_item_id, entry>` |
| GRADE NULL SEMANTICS OWNER | Grades | `computeReleasedStudentSummary` — `entry?.points ?? null` |
| GRADE PER-ITEM PERCENTAGE OWNER | Grades | `percentageOf` (same function used by `getStudentGradebook` at line 189) |
| GRADE OVERALL OWNER | Grades | `computeOverall` |
| ROUNDING OWNER | Grades | `computeOverall` (half-up) and `percentageOf` (half-up) |
| REPORTS | — | DTO projection/orchestration only |

---

## 10. GRADE SINGLE-SOURCE-OF-TRUTH DESIGN

### New Canonical Helper

**Function**: `computeReleasedStudentSummary`
**Location**: `apps/api/src/modules/grades/grade-score.ts`
**Visibility**: EXPORTED

```typescript
export interface GradeStudentSummary {
  gradeItems: Array<{
    gradeItemId: string;
    gradeItemName: string;
    maxPoints: string;          // NOT NULL per schema check constraint
    points: string | null;
    percentage: number | null;
  }>;
  overall: WiredOverall | null;
}

export function computeReleasedStudentSummary(
  items: ReadonlyArray<{ id: string; name: string; status: string; max_points: string }>,
  entries: ReadonlyArray<{ grade_item_id: string; offering_enrollment_id: string; points: string | null }>,
  offeringEnrollmentId: string,
): GradeStudentSummary {
  const ownEntries = entries.filter(e => e.offering_enrollment_id === offeringEnrollmentId);
  const byEntry = new Map(ownEntries.map(e => [e.grade_item_id, e]));
  const releasedItems = items.filter(i => i.status === 'released');

  const gradeItems = releasedItems.map(item => {
    const entry = byEntry.get(item.id);
    const points = entry?.points ?? null;
    return {
      gradeItemId: item.id,
      gradeItemName: item.name,
      maxPoints: item.max_points,
      points,
      percentage: percentageOf(points, item.max_points),
    };
  });

  const pairs = releasedItems.map(item => ({
    max_points: item.max_points,
    points: byEntry.get(item.id)?.points ?? null,
  }));

  return { gradeItems, overall: computeOverall(pairs) };
}
```

**Uses `percentageOf`** — the same function used by `getStudentGradebook` at line 189. No second percentage formula.

### Existing Grades Path Uses Same Helper

`computeStudentOverall` (PRIVATE) refactored to delegate:

```typescript
function computeStudentOverall(
  items: GradeItemRow[],
  allEntries: GradeEntryRow[],
  offeringEnrollmentId: string,
): WiredOverall | null {
  return computeReleasedStudentSummary(items, allEntries, offeringEnrollmentId).overall;
}
```

`buildRosterRow` updated to pass `offeringEnrollmentId`:

```typescript
overall: computeStudentOverall(gradebook.items, gradebook.entries, offeringEnrollmentId),
```

### Reports Grade Call Path

Reports → `computeReleasedStudentSummary(items, entries, enrollmentId)` → `{ gradeItems, overall }` → DTO mapping only.

---

## 11. GRADE SEARCH STRATEGY

**Choice**: A — Backward-compatible Grades repository extension.

`listRosterRows` gains an optional `search?: string` parameter. Existing callers without search preserve identical behavior (default `undefined` → no predicate).

### Modified Signature

```typescript
export async function listRosterRows(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
  limit: number,
  offset: number,
  search?: string,        // NEW — optional student name filter
): Promise<RosterRowRecord[]>
```

### Search Predicate

```sql
[AND au.display_name ILIKE :searchPattern ESCAPE '\']
```

Applied only when `search` is defined and non-empty after trim. Same escaping contract as Attendance (§6).

### Modified File

`apps/api/src/modules/grades/grade-roster.repository.ts` — add optional parameter + conditional WHERE clause.

### Behavioral Guarantee

All existing callers (`getManagerGradebook`, `getStudentGradebook`, etc.) pass no `search` argument → default `undefined` → no predicate added → identical SQL and results.

---

## 12. maxPoints TYPE

**Schema**: `numeric("max_points", { precision: 10, scale: 2 }).notNull()` with check `>= 0.01 AND <= 99999999.99`.

**TypeScript type**: `string` (NOT `string | null`).

**Reports DTO**: `maxPoints: string` — consistent with schema.

---

## 13. PER-ITEM PERCENTAGE CONTRACT

**Formula**: `percentageOf(points, maxPoints)` from `grade-score.ts:217`.

```typescript
export function percentageOf(points: string | null, maxPoints: string): number | null {
  if (points === null) return null;
  const p = parseHundredths(points);
  const m = parseHundredths(maxPoints);
  if (m <= 0n) return null;
  const bips = (p * 10000n + m / 2n) / m;
  const value = Number(bips) / 100;
  return value > 100 ? 100 : value;
}
```

**Edge cases** (from existing Grades behavior):
- `points = null` → `null` (ungraded)
- `maxPoints` = never null (schema constraint), never zero (check constraint `>= 0.01`)
- `percentage > 100` → clamped to `100`
- Half-up rounding via BigInt bips arithmetic
- Decimal precision: 2 decimal places (hundredths)

Reports uses this exact function. No new percentage formula.

---

## 14. OFFERING SELECTOR CONTRACT

### Query DTO

```typescript
{ search?: string, limit?: number, offset?: number }
```

### Response DTO

```typescript
{
  success: true,
  data: {
    offerings: Array<{
      subjectOfferingId: string,
      subjectName: string,
      termName: string,
      offeringStatus: "active" | "archived",
    }>,
    limit: number,
    offset: number,
    hasMore: boolean,
  }
}
```

### Pagination: `limit + 1` technique

### Ordering: `at.name ASC, s.name ASC, so.id ASC`

### Search: parameterized ILIKE on `s.name` or `at.name`

---

## 15. SELECTOR PERMISSION MODEL

| Actor | Permission | Scope |
|-------|-----------|-------|
| Admin | `reports.read` + `academics.manage` | All offerings |
| Teacher | `reports.read` | Assigned only |
| Student | N/A | Cannot access |

---

## 16. STABLE ROW IDENTITY

`offering_enrollment_id` as `rowId`. UUID PK, tenant-scoped, NOT used for authorization.

---

## 17. PRIVACY CONTRACT

| Field | Included |
|-------|----------|
| `rowId` | YES |
| `studentName` | YES |
| `studentEmail` | NO |
| `membershipId` | NO |
| `applicationUserId` | NO |

---

## 18. DATE RANGE VALIDATION

`dateFrom > dateTo` → 400 via Zod `.refine()`.

---

## 19. SEARCH ESCAPING

Parameterized Drizzle. `%` and `_` escaped with `\`. `ESCAPE '\'` clause.

---

## 20. READ CONSISTENCY

2 READ COMMITTED statements per report. Bounded inconsistency acceptable for V1.

---

## 21. EXPLAIN RESULTS

- Index/schema inspection shows appropriate existing indexes
- Populated tables used index-backed paths
- Seq Scans on empty fixtures expected at current cardinality
- No structurally missing index identified

---

## 22. MIGRATION 0019

**NO.** 0019 remains ABSENT.

---

## 23. DELTAS

| Delta | Value |
|-------|-------|
| Permission | +0 |
| Role-mapping | +0 |
| Dependency (production) | +0 |
| Dependency (development) | +0 |

---

## 24. FINAL API ENDPOINT INVENTORY

| # | Method | Path | Permission |
|---|--------|------|-----------|
| 1 | GET | `/api/v1/reports/offerings` | `reports.read` |
| 2 | GET | `/api/v1/reports/attendance` | `reports.read` |
| 3 | GET | `/api/v1/reports/grades` | `reports.read` |

---

## 25. FINAL DTO INVENTORIES

### GET `/api/v1/reports/offerings`

```typescript
{
  success: true,
  data: {
    offerings: Array<{
      subjectOfferingId: string,
      subjectName: string,
      termName: string,
      offeringStatus: "active" | "archived",
    }>,
    limit: number,
    offset: number,
    hasMore: boolean,
  }
}
```

### GET `/api/v1/reports/attendance`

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

### GET `/api/v1/reports/grades`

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

## 26. GRADE FILTER CONTRACT

| Parameter | Type | Default | Max | Required |
|-----------|------|---------|-----|----------|
| `subjectOfferingId` | UUID | — | — | YES |
| `search` | string | (none) | 100 | NO |
| `limit` | integer | 20 | 100 | NO |
| `offset` | integer | 0 | — | NO |

---

## 27. REPORT QUERY KEY STRUCTURE

### Gate Pattern

`apps/web/src/features/reports/report-gate.ts` — derives from `useAuth()`, `useMeBootstrap()`, `useInstitution()`. Returns `{ applicationUserId, institutionMembershipId, institutionId, scopeReady, reportsRead }`.

### Key Factory

`apps/web/src/features/reports/report-keys.ts`:

```typescript
type Gate = ReturnType<typeof useReportGate>;
const scope = (g: Gate) =>
  [g.applicationUserId, g.institutionMembershipId, g.institutionId] as const;

export const reportKeys = {
  all: ["reports"] as const,

  offerings: (g: Gate, q: NormalizedOfferingQuery) =>
    ["reports", "offerings", ...scope(g), q] as const,

  attendance: (g: Gate, offeringId: string, q: NormalizedAttendanceQuery) =>
    ["reports", "attendance", ...scope(g), offeringId, q] as const,

  grades: (g: Gate, offeringId: string, q: NormalizedGradeQuery) =>
    ["reports", "grades", ...scope(g), offeringId, q] as const,
};
```

**Identity**: `[applicationUserId, institutionMembershipId, institutionId]` — 3-tuple (same as Grades/Notifications).

### Filter Normalization

```typescript
interface NormalizedOfferingQuery {
  search: string;   // undefined → ''
  limit: number;    // undefined → 50
  offset: number;   // undefined → 0
}

interface NormalizedAttendanceQuery {
  dateFrom: string | undefined;
  dateTo: string | undefined;
  search: string;   // undefined → ''
  limit: number;    // undefined → 20
  offset: number;   // undefined → 0
}

interface NormalizedGradeQuery {
  search: string;   // undefined → ''
  limit: number;    // undefined → 20
  offset: number;   // undefined → 0
}
```

Normalization: `undefined` search → `''`, undefined limit → default, offset 0 → 0. Deterministic property ordering.

---

## 28. REPORT QUERY CACHE BEHAVIOR

| Property | Value |
|----------|-------|
| Polling | NONE |
| Refetch interval | NONE |
| Window focus | useRepository default (refetch on focus) |
| Background polling | NONE |
| Mutations | NONE (read-only) |

---

## 29. OFFERING SELECTOR WEB PAGING STRATEGY

**`useQuery` per page** (same pattern as Grades, Notifications, Content).

- Each `{ search, limit, offset }` combination is a separate cache entry
- Search changes → reset offset to 0 → new cache entry
- Load more → increment offset → new cache entry
- Changing institution/membership → new cache namespace (different scope tuple)

No `useInfiniteQuery`. No new dependencies.

---

## 30. FINAL NEW FILE INVENTORY

| # | File | Purpose | Est. Lines | Size? |
|---|------|---------|-----------|-------|
| 1 | `packages/shared/src/schemas/report.schema.ts` | Zod schemas | 110–140 | ✓ |
| 2 | `apps/api/src/modules/reports/report.routes.ts` | 3 Fastify routes | 80–100 | ✓ |
| 3 | `apps/api/src/modules/reports/report.service.ts` | Orchestration + offering SQL | 120–150 | ✓ |
| 4 | `apps/api/src/modules/reports/attendance-report.repository.ts` | Attendance SQL | 100–130 | ✓ |
| 5 | `apps/api/src/modules/reports/grade-report.repository.ts` | Grade report (calls Grades) | 70–100 | ✓ |
| 6 | `apps/api/src/modules/reports/report-policy.ts` | Access policy | 15–25 | ✓ |
| 7 | `apps/web/src/features/reports/index.ts` | Barrel | 1–3 | ✓ |
| 8 | `apps/web/src/features/reports/report-gate.ts` | Auth gate | 35–50 | ✓ |
| 9 | `apps/web/src/features/reports/report-keys.ts` | Query keys | 40–55 | ✓ |
| 10 | `apps/web/src/features/reports/use-reports.ts` | Query hooks | 60–80 | ✓ |
| 11 | `apps/web/src/features/reports/ReportsPage.tsx` | Page component | 160–210 | ✓ |
| 12 | `apps/api/src/modules/reports/report.service.integration.test.ts` | API tests | 500–600 | EXEMPT |
| 13 | `apps/web/src/features/reports/report.test.tsx` | Web tests | 200–250 | EXEMPT |

**Total new files: 13**

---

## 31. FINAL MODIFIED FILE INVENTORY

| # | File | Change | Est. Delta |
|---|------|--------|-----------|
| 1 | `packages/shared/src/index.ts` | Add report schema exports | +1 line |
| 2 | `apps/api/src/app.ts` | Register `reportRoutes` | +1 line |
| 3 | `apps/api/src/modules/grades/grade-score.ts` | Add `computeReleasedStudentSummary` + `GradeStudentSummary` | +40 lines |
| 4 | `apps/api/src/modules/grades/grade-gradebook.service.ts` | Delegate `computeStudentOverall` to canonical helper; remove dead `ownFiltered` | net −5 lines |
| 5 | `apps/api/src/modules/grades/grade-roster.repository.ts` | Add optional `search?` parameter to `listRosterRows` | +8 lines |
| 6 | `apps/web/src/app/App.tsx` | Add `/reports` route | +8 lines |
| 7 | `apps/web/src/app/AppShell.tsx` | Add "Reports" nav group | +3 lines |

**Total modified files: 7** (3 Grades + 4 Reports)

---

## 32. EXACT API TEST INVENTORY

| # | Test | Description |
|---|------|-------------|
| 1 | Unauthenticated → 401 | Missing auth token |
| 2 | Missing `reports.read` → 403 | Permission not in role |
| 3 | Student → 403 on offerings | Student role |
| 4 | Student → 403 on attendance | Student role |
| 5 | Student → 403 on grades | Student role |
| 6 | Invalid query params → 400 | Malformed UUID |
| 7 | `dateFrom > dateTo` → 400 | Date validation |
| 8 | `dateFrom` only → 200 | Partial bound |
| 9 | `dateTo` only → 200 | Partial bound |
| 10 | Cross-tenant offering → 404 | Institution B from A |
| 11 | Nonexistent offering → 404 | Random UUID |
| 12 | Unauthorized teacher → 403 | Not assigned |
| 13 | Assigned teacher → 200 | Sees assigned offering |
| 14 | Admin sees all → 200 | Views any offering |
| 15 | Offerings: default pagination | limit=50, hasMore |
| 16 | Offerings: hasMore second page | limit+1 |
| 17 | Offerings: search | ILIKE |
| 18 | Offerings: deterministic ordering | at.name, s.name, so.id ASC |
| 19 | Offerings: teacher scoped | Unassigned excluded |
| 20 | Offerings: tenant isolation | Cross-tenant excluded |
| 21 | Offerings: archived included | Both statuses |
| 22 | Attendance: empty offering → 200 | All counts 0 |
| 23 | Attendance: zero-attendance + no date | Row present, all 0 |
| 24 | Attendance: zero-attendance + date | Row present, all 0 |
| 25 | Attendance: populated → 200 | Correct counts |
| 26 | Attendance: date range consistency | Same window |
| 27 | Attendance: cancelled excluded | Not counted |
| 28 | Attendance: student search | ILIKE |
| 29 | Attendance: withdrawn excluded | Not in report |
| 30 | Attendance: completed excluded | Not in report |
| 31 | Attendance: active included | In report |
| 32 | Attendance: inactive academic enrollment excluded | `ae.status != active` |
| 33 | Attendance: inactive membership excluded | `im.status != active` |
| 34 | Attendance: pagination | limit/offset/hasMore |
| 35 | Attendance: deterministic ordering | display_name, rowId ASC |
| 36 | Attendance: record before dateFrom → excluded | Not counted |
| 37 | Attendance: record after dateTo → excluded | Not counted |
| 38 | Attendance: record on cancelled → excluded | Not counted |
| 39 | Attendance: mixed in/out range | Only in-range counted |
| 40 | Grade: empty offering → 200 | No released items |
| 41 | Grade: released items only | Draft/archived excluded |
| 42 | Grade: overall matches computeReleasedStudentSummary | Parity |
| 43 | Grade: ungraded student | null → null percentage |
| 44 | Grade: student search | ILIKE |
| 45 | Grade: search with limit+1 pagination | hasMore correct |
| 46 | Grade: pagination | limit/offset/hasMore |
| 47 | Grade: deterministic ordering | oe.id ASC |
| 48 | Grade: withdrawn included | All statuses |
| 49 | Grade: completed included | All statuses |
| 50 | Grade: active included | In report |
| 51 | Admin GET attendance archived → 200 | Historical |
| 52 | Assigned teacher GET attendance archived → 200 | Historical |
| 53 | Unassigned teacher GET attendance archived → 403 | Historical |
| 54 | Admin GET grades archived → 200 | Historical |
| 55 | Assigned teacher GET grades archived → 200 | Historical |
| 56 | Unassigned teacher GET grades archived → 403 | Historical |
| 57 | Grade parity: released visible | Extraction OK |
| 58 | Grade parity: draft excluded | Extraction OK |
| 59 | Grade parity: archived excluded | Extraction OK |
| 60 | Grade parity: missing entry → null | Extraction OK |
| 61 | Grade parity: per-item percentage identical | Uses `percentageOf` |
| 62 | Grade parity: decimal precision identical | Same `parseHundredths` |
| 63 | Grade parity: overall identical | Same `computeOverall` |
| 64 | Grade parity: Reports matches canonical Grades | Cross-path |

**API TESTS PLANNED: 64**

---

## 33. EXACT WEB TEST INVENTORY

| # | Test | Description |
|---|------|-------------|
| 1 | Permission guard blocks student | AccessDenied |
| 2 | Permission guard allows teacher | ReportsPage |
| 3 | Permission guard allows admin | ReportsPage |
| 4 | Nav visibility with `reports.read` | Visible |
| 5 | Nav hidden for students | Hidden |
| 6 | Offering selector loads | Fetched on load |
| 7 | Offering selector: archived visible | Both statuses |
| 8 | Offering selector: teacher scoped | Assigned only |
| 9 | Offering selector: search | Input filters |
| 10 | Offering selector: load more | Next page |
| 11 | Default tab loads attendance | Active |
| 12 | Tab switching | Grades tab loads |
| 13 | Filters render | All visible |
| 14 | Loading state | Loading text |
| 15 | Empty state | "No data" |
| 16 | Error state | Error message |
| 17 | Attendance data rendering | Counts correct |
| 18 | Grade data rendering | Items + overall |
| 19 | Student search | Filters rows |
| 20 | Pagination controls | Next/prev |
| 21 | Date range validation | 400 shown |
| 22 | Attendance zero-records + date | All 0 |
| 23 | Archived offering attendance | Empty items |
| 24 | Archived offering grades | Students shown |
| 25 | Cache: changing membershipId | Distinct key |
| 26 | Cache: changing institutionId | Distinct key |
| 27 | Cache: attendance filter change | Distinct key |
| 28 | Cache: grade offering change | Distinct key |
| 29 | Cache: offering selector keying | Deterministic |

**WEB TESTS PLANNED: 29**

---

## 34. DB/MIGRATION TEST DECISION

**DB tests: NOT REQUIRED.** No migration.

---

## 35. IN SCOPE

| Item |
|------|
| Attendance Report (factual counts, no percentage) |
| Grade Report (reuses computeReleasedStudentSummary) |
| Reports-owned paginated offering selector |
| Teacher/admin scope via ReportAccessPolicy |
| Historical offering access |
| Enrollment: Attendance 3-predicate active, Grades all-statuses |
| Offset pagination |
| Student name search with LIKE escaping |
| Date range validation |
| Responsive/RTL |

---

## 36. OUT OF SCOPE

| Item |
|------|
| Student Academic Summary |
| Assignment/Assessment Reports |
| CSV/PDF export |
| Saved/scheduled reports |
| Dashboard/KPIs |
| Cross-offering analytics |
| GPA/letter grades |
| Attendance percentage/rate |
| Status filter on attendance |
| gradeItemId filter |
| studentMembershipId filter |
| academicYearId/academicTermId filters |

---

## 37. DEFERRED

| Item |
|------|
| Student Academic Summary (V2) |
| CSV/PDF export |
| Assignment Report |
| Assessment Report |
| Dashboard integration |

---

## 38. UNRESOLVED CONTRACT QUESTIONS

**NONE**

---

## 39. BLOCKERS

**NONE**

---

## 40. REQUIRED FINAL REPORT

### 1. ATTENDANCE ROSTER ELIGIBILITY CONTRACT

Three active statuses required: `oe.status = 'active'`, `ae.status = 'active'`, `im.status = 'active'`. JOIN to `academic_enrollments`. No role filter.

### 2. ATTENDANCE SEARCH SQL

```sql
[AND u.display_name ILIKE :searchPattern ESCAPE '\']
```

Applied when `search` is defined and non-empty after trim. Max 100 chars.

### 3. FINAL ATTENDANCE QUERY PARAMS

`subjectOfferingId` (REQ), `dateFrom?`, `dateTo?`, `search?` (max 100), `limit` (default 20, max 100), `offset` (default 0).

### 4. GRADE SEARCH STRATEGY

A — Backward-compatible extension. `listRosterRows` gains optional `search?: string`. Existing callers unchanged.

### 5. GRADE ROSTER QUERY OWNER

`listRosterRows` in `grade-roster.repository.ts` — adds optional search. Reports calls same function with search.

### 6. GRADE CANONICAL OWNERSHIP TABLE

| Concern | Owner |
|---------|-------|
| VISIBLE ITEMS | `computeReleasedStudentSummary` |
| ITEM DTO MAPPING | `mapGradeItemWire` / inline in `getStudentGradebook` |
| ENTRY MATCH | `computeReleasedStudentSummary` |
| NULL SEMANTICS | `computeReleasedStudentSummary` |
| PER-ITEM PERCENTAGE | `percentageOf` |
| OVERALL | `computeOverall` |
| ROUNDING | `computeOverall` + `percentageOf` |

### 7. maxPoints TYPE

`string` (NOT NULL per schema check constraint `>= 0.01`).

### 8. PER-ITEM PERCENTAGE CONTRACT

`percentageOf(points, maxPoints)`. `null` points → `null`. Clamped to max 100. Half-up BigInt bips. Same function as `getStudentGradebook` line 189.

### 9. EXISTING GRADES CALL PATH

`getManagerGradebook` → `buildRosterRow` → `computeStudentOverall` → `computeReleasedStudentSummary` → `computeOverall`

`getStudentGradebook` → inline per-item map using `percentageOf` (unchanged)

### 10. REPORTS GRADE CALL PATH

Reports → `computeReleasedStudentSummary(items, entries, enrollmentId)` → `{ gradeItems, overall }` → DTO mapping.

### 11. REPORT QUERY KEY STRUCTURE

`["reports", "attendance"|"grades"|"offerings", applicationUserId, institutionMembershipId, institutionId, ...filters]`

### 12. FILTER NORMALIZATION

Undefined search → `''`. Undefined limit → default. Offset 0 → 0. Deterministic property ordering.

### 13. OFFERING SELECTOR WEB PAGING

`useQuery` per page. Search resets offset. Load more increments offset.

### 14. CACHE BEHAVIOR

Read-only. No polling. No mutations. Refetch on window focus (repository default).

### 15. FINAL FILE INVENTORY

New: 13. Modified: 7.

### 16. EXACT API TEST COUNT

64.

### 17. EXACT WEB TEST COUNT

29.

### 18. MIGRATION 0019 DECISION

NO. 0019 ABSENT.

### 19. PERMISSION / ROLE / DEPENDENCY DELTAS

+0 / +0 / +0 production / +0 development.

### 20. UNRESOLVED QUESTIONS

NONE.

### 21. BLOCKERS

NONE.

---

## 41. ALREADY-CLOSED DECISIONS

All 15 prior decisions preserved. No reopenings.

---

## 42. FINAL PLAN VERDICT

---

REPORTS PLAN:
NOT YET VALIDATED

CURRENT BASELINE:
DB 252
API 1218
WEB 1127
TOTAL 2597

LATEST MIGRATION:
0018

0019:
ABSENT

PERMISSION DELTA:
+0

ROLE-MAPPING DELTA:
+0

DEPENDENCY DELTA:
+0 production
+0 development

REPORTS REQUIRES MIGRATION 0019:
NO

UNRESOLVED CONTRACT QUESTIONS:
NONE

NO OFFICIAL BUILD NUMBER ASSIGNED

READY FOR REPORTS IMPLEMENTATION:
PENDING REVIEW

---

READY FOR REPORTS PLAN REVIEW
