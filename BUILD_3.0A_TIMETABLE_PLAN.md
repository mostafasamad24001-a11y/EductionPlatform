# Build 3.0A — Timetable & Scheduling Foundation
## Complete 92-Section Plan

---

## 1. Plan Result

**READY**

All 43 correction items resolved. All architectural decisions frozen. Dedicated shared schema file. Error catalog impact included. Active reference validation is explicit. Metadata-only PATCH bypasses scheduling validation. Set-based caller scope in main query. 2-query list/detail enrichment. Strict HH:MM and YYYY-MM-DD transport. Exact advisory lock SQL. 5 FKs. Redundant indexes removed. Exact migration counts. Corrected test plans. Exact 92-section numbering.

---

## 2. Existing Scheduling Source Audit

**Total existing scheduling implementation: NONE.**

The entire scheduling domain is greenfield. Only reserved permission keys exist:

| Artifact | File | Status |
|----------|------|--------|
| `timetable.read` key | `packages/shared/src/schemas/permissions.schema.ts` line 30 | Permission catalog entry #19 |
| `timetable.manage` key | `packages/shared/src/schemas/permissions.schema.ts` line 31 | Permission catalog entry #20 |
| Student seed: `timetable.read` | `packages/database/src/seeds/seed-system-data.ts` line 21 | Seeded |
| Teacher seed: `timetable.read` | `packages/database/src/seeds/seed-system-data.ts` line 38 | Seeded |
| Admin seed: `timetable.read` + `timetable.manage` | `packages/database/src/seeds/seed-system-data.ts` lines 60-61 | Seeded |

No database tables, no API modules, no shared schemas, no UI components, no migrations, no documentation exist for scheduling.

---

## 3. Existing Calendar Audit

**No calendar functionality exists.**

Zero occurrences of "calendar", "session" (academic context), "lesson", "timeslot", "period" (scheduling context), "weekday", "recurrence", or "academic calendar" in any project source code.

---

## 4. Academic Relationships

### year:
- Table: `academic_years`
- Key columns: `id`, `institution_id`, `name`, `start_date` (date), `end_date` (date), `status` (active/archived)
- Unique: `(institution_id, name)`
- Check: `start_date <= end_date`
- Archive guard: **NONE** — `academic-year.service.ts` does not check for active child references before archiving

### term:
- Table: `academic_terms`
- Key columns: `id`, `institution_id`, `academic_year_id`, `sequence`, `name`, `start_date` (date), `end_date` (date), `status` (active/archived)
- FK: `(institution_id, academic_year_id)` → academic_years, RESTRICT
- Unique: `(academic_year_id, sequence)`, `(institution_id, academic_year_id, name)`
- Check: `start_date <= end_date`, `sequence > 0`
- Archive guard: **UNIDIRECTIONAL ONLY** — prevents active term from referencing archived year; does NOT prevent archiving term while active SubjectOffering references it

### cohort:
- Table: `academic_cohorts`
- Key columns: `id`, `institution_id`, `academic_year_id`, `academic_program_id?`, `academic_level_id?`, `parent_cohort_id?`, `name`, `capacity?`, `status` (active/archived)
- Self-referential FK: `parent_cohort_id` → same table
- Archive guard: **UNIDIRECTIONAL ONLY** — prevents active cohort from referencing archived parents; does NOT prevent archiving cohort while active SubjectOffering references it

### subject:
- Table: `subjects`
- Key columns: `id`, `institution_id`, `code?`, `name`, `description?`, `status` (active/archived)
- Unique: `(institution_id, name)`
- Archive guard: **NONE** — `subject.service.ts` does not check for active child references before archiving

### offering:
- Table: `subject_offerings`
- Key columns: `id`, `institution_id`, `subject_id`, `academic_term_id`, `academic_cohort_id`, `status` (active/archived)
- FKs: subject, term, cohort — all composite tenant-safe, RESTRICT
- Unique: `(institution_id, academic_term_id, subject_id, academic_cohort_id)`
- Archive guard: **UNIDIRECTIONAL ONLY** — prevents active offering from referencing archived parents; does NOT prevent archiving offering while active scheduled_sessions reference it (RESTRICT FK handles this at DB level)

### application_user (teacher display source):
- Table: `application_users`
- Key columns: `id`, `email` (NOT NULL), `display_name` (nullable), `first_name` (nullable), `last_name` (nullable), `avatar_url` (nullable), `phone` (nullable)
- `display_name` is nullable. Display name composition must handle null gracefully.

---

## 5. Teaching Relationship

### TeachingAssignment:
- Table: `teaching_assignments`
- Key columns: `id`, `institution_id`, `institution_membership_id`, `subject_offering_id`
- Unique: `(institution_id, institution_membership_id, subject_offering_id)`
- **No status column** — assignments are permanent records
- **No `ON DELETE CASCADE`** — all RESTRICT
- Role-agnostic by design (no "teacher" role check at DB level)

### Multiplicity:
- **One offering CAN have multiple teachers.** The unique constraint is on (institution, teacher, offering), not on (institution, offering).

### Critical architectural fact:
TeachingAssignment has hard DELETE with no historical status. If `scheduled_session_teachers` FK-referenced `teaching_assignments`, RESTRICT would permanently block deletion of assignments referenced by historical sessions. This is why session-level teacher ownership stores `institution_membership_id` directly — no FK to teaching_assignments.

---

## 6. Timetable Domain Goal

Represent concrete teaching sessions within an institution's academic schedule. Each session is a specific date, time range, and optional location for a subject offering, with explicit teacher assignment at the session level. The API response must be self-sufficient for timetable.read consumers who do not have academics.read.

---

## 7. Recommended Build 3.0A Scope

### In:
- `scheduled_sessions` database table
- `scheduled_session_teachers` database table
- Migration 0009
- Shared Zod schemas (dedicated file)
- API module: CRUD + conflict detection + term bounds validation
- Enriched response with structural summaries and teacher identity
- Concurrency safety via advisory locks + row-level locking
- Caller-scoped read authorization (set-based in main query)
- New error classes in central error catalog
- DB tests, service tests, HTTP integration tests
- Permission reuse (no new permissions)

### Out:
- Frontend (Build 3.0B)
- Admin subject/cohort/teacher lookup/discovery endpoints (Build 3.0C)
- Recurrence rules (future build)
- Normalized rooms (future build)
- Session types (future build)
- Attendance implementation (future module)
- Audit logging (future build)
- RLS/Realtime (out of scope)

---

## 8. Proposed Build Sequence

| Build | Scope | Dependency |
|-------|-------|------------|
| **3.0A** | DB + API: scheduled_sessions foundation with session-level teachers, enriched response | None |
| **3.0B** | Frontend: timetable read views (student, teacher, admin) | 3.0A |
| **3.0C** | Frontend: timetable admin write + admin lookup/discovery endpoints | 3.0B |
| **3.1** | Recurrence rules + generation helper | 3.0C |
| **3.2** | Normalized rooms + room conflict detection | 3.0C |
| **3.3** | Session types + exceptions/cancellations | 3.0C |
| **3.4** | Attendance integration | 3.0A (forward-compatible) |

---

## 9. Core Data Model Decision

**Two entities: `scheduled_sessions` + `scheduled_session_teachers`**

A session represents one concrete teaching occurrence on a specific date. Teachers are explicitly assigned at the session level via a join table, not derived from current TeachingAssignments.

Relationship chain:
```
scheduled_sessions
  → subject_offerings (gives: subject, term, cohort, year via joins)
  → institutions (tenant isolation)

scheduled_session_teachers
  → scheduled_sessions (gives: session)
  → institution_memberships (gives: teacher identity → application_users)
```

---

## 10. Recurrence Model

**Decision: Date-specific session rows.** Each `scheduled_sessions` row stores a concrete `date` + `start_time` + `end_time`. No weekly rules, no occurrence generation.

---

## 11. Attendance Forward Compatibility

Future attendance will need a stable `scheduled_session_id` per date per offering. Date-specific rows provide this naturally. No DB test in 3.0A for a future attendance FK that does not exist.

---

## 12. Room / Location Decision

**Decision: Free-text `location` column on `scheduled_sessions`.** Nullable text field, max 255 characters, trimmed, blank → null. No normalized room table. Deferred to Build 3.2.

---

## 13. Session Type Decision

**Decision: No session type in Build 3.0A.** Sessions are generic teaching occurrences.

---

## 14. Time Representation

| Field | PostgreSQL Type | Transport Format |
|-------|----------------|-----------------|
| `date` | `date` | `YYYY-MM-DD` (strict civil calendar) |
| `start_time` | `time` (without timezone) | `HH:MM` (24-hour, 00:00–23:59) |
| `end_time` | `time` (without timezone) | `HH:MM` (24-hour, 00:00–23:59) |

**Transport rules:**
- Request: `HH:MM` validated by Zod regex `^([01]\d|2[0-3]):[0-5]\d$`
- Response: normalized to same `HH:MM` format (PostgreSQL/Drizzle may yield `HH:MM:SS` — strip seconds)
- `startTime < endTime` validated after parsing minutes-since-midnight
- DB CHECK `start_time < end_time` remains final defense

**Date rules:**
- Request: `YYYY-MM-DD` validated by Zod as strict civil date
- Reject invalid dates such as `2026-02-30`
- Date-range arithmetic uses calendar-day semantics, not local runtime timezone

---

## 15. Institution Timezone

**Existing:** `institutions.timezone` — `text`, NOT NULL, default `"UTC"`. Column exists but is dormant. Not modified in this build.

---

## 16. Term Bounds

**Rule:** Every `scheduled_sessions.date` must fall within the `start_date` and `end_date` of the session's subject offering's academic term. Enforcement: service-level.

---

## 17. Status / Cancellation Model

```sql
status text DEFAULT 'scheduled' NOT NULL
CHECK (status IN ('scheduled', 'cancelled'))
```

- `scheduled` — active session
- `cancelled` — session cancelled but history preserved

**Adding new status values in the future WOULD require altering the DB CHECK constraint via a migration.**

---

## 18. Historical Behavior

- Archived academic years/terms remain queryable
- Sessions created for past dates remain in the database
- Deleting an archived offering does not delete its sessions (RESTRICT FK)
- Historical timetable data is preserved indefinitely (no automatic cleanup)
- Cancellation is the normal operation for real-world cancelled classes
- Hard DELETE exists for erroneous/removable records
- Future attendance FK may RESTRICT delete of sessions with attendance records

---

## 19. Cohort Conflict

**Rule:** Two sessions for the same cohort must not overlap on the same date. Scope: same `academic_cohort_id` derived from `subject_offerings`. Parent/child cohorts: NOT enforced in 3.0A. Enforcement: service-level within advisory-locked transaction.

---

## 20. Teacher Conflict

**Rule:** Two sessions involving the same teacher must not overlap on the same date. Source: teachers via `scheduled_session_teachers`, NOT current TeachingAssignments. Enforcement: service-level set-based query within advisory-locked transaction.

---

## 21. Room Conflict

**Decision: NOT enforced in Build 3.0A.** Deferred to Build 3.2.

---

## 22. Overlap Semantics

**Half-open interval: `[start_time, end_time)`**

Two sessions overlap if:
```
session1.start_time < session2.end_time
AND session2.start_time < session1.end_time
```

Sessions sharing an endpoint do NOT overlap.

---

## 23. Parent/Child Cohort Conflict

**Decision: NOT enforced in Build 3.0A.** Deferred.

---

## 24. Proposed Tables

**Two new tables:**
1. `scheduled_sessions` — core session data
2. `scheduled_session_teachers` — session-level teacher assignments

---

## 25. Table Columns

### scheduled_sessions

| # | Column | Type | Nullable | Default |
|---|--------|------|----------|---------|
| 1 | `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| 2 | `institution_id` | `uuid` | NOT NULL | — |
| 3 | `subject_offering_id` | `uuid` | NOT NULL | — |
| 4 | `date` | `date` | NOT NULL | — |
| 5 | `start_time` | `time` | NOT NULL | — |
| 6 | `end_time` | `time` | NOT NULL | — |
| 7 | `location` | `text` | **NULL** | — |
| 8 | `notes` | `text` | **NULL** | — |
| 9 | `status` | `text` | NOT NULL | `'scheduled'` |
| 10 | `created_at` | `timestamptz` | NOT NULL | `now()` |
| 11 | `updated_at` | `timestamptz` | NOT NULL | `now()` |

### scheduled_session_teachers

| # | Column | Type | Nullable | Default |
|---|--------|------|----------|---------|
| 1 | `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| 2 | `institution_id` | `uuid` | NOT NULL | — |
| 3 | `scheduled_session_id` | `uuid` | NOT NULL | — |
| 4 | `institution_membership_id` | `uuid` | NOT NULL | — |
| 5 | `created_at` | `timestamptz` | NOT NULL | `now()` |

---

## 26. Primary / Unique Constraints

### scheduled_sessions

| Constraint | Columns | Type |
|------------|---------|------|
| `scheduled_sessions_pkey` | `id` | PRIMARY KEY |
| `scheduled_sessions_institution_id_unique` | `(institution_id, id)` | UNIQUE INDEX |
| `scheduled_sessions_offering_date_time_unique` | `(institution_id, subject_offering_id, date, start_time)` | UNIQUE INDEX |

### scheduled_session_teachers

| Constraint | Columns | Type |
|------------|---------|------|
| `scheduled_session_teachers_pkey` | `id` | PRIMARY KEY |
| `scheduled_session_teachers_institution_id_unique` | `(institution_id, id)` | UNIQUE INDEX |
| `scheduled_session_teachers_session_membership_unique` | `(institution_id, scheduled_session_id, institution_membership_id)` | UNIQUE INDEX |

---

## 27. Foreign Keys

### scheduled_sessions

| # | Columns | References | ON DELETE |
|---|---------|------------|-----------|
| 1 | `(institution_id)` | `institutions(id)` | RESTRICT |
| 2 | `(institution_id, subject_offering_id)` | `subject_offerings(institution_id, id)` | RESTRICT |

### scheduled_session_teachers

| # | Columns | References | ON DELETE |
|---|---------|------------|-----------|
| 3 | `(institution_id)` | `institutions(id)` | RESTRICT |
| 4 | `(institution_id, scheduled_session_id)` | `scheduled_sessions(institution_id, id)` | RESTRICT |
| 5 | `(institution_id, institution_membership_id)` | `institution_memberships(institution_id, id)` | RESTRICT |

**Total: 5 FKs.** All composite tenant-safe (institution_id first). All RESTRICT. No FK to `teaching_assignments`.

---

## 28. Tenant Safety

Every row in both tables has `institution_id NOT NULL`. All FKs are composite with `institution_id` as the leading column. API service extracts `institutionId` from the authenticated tenant context, never from the request body.

---

## 29. Check Constraints

### scheduled_sessions

| Name | Expression |
|------|------------|
| `scheduled_sessions_status_check` | `CHECK (status IN ('scheduled', 'cancelled'))` |
| `scheduled_sessions_time_check` | `CHECK (start_time < end_time)` |

### scheduled_session_teachers

No CHECK constraints beyond NOT NULL.

---

## 30. Indexes

### scheduled_sessions

| Name | Columns | Type | Purpose |
|------|---------|------|---------|
| `scheduled_sessions_pkey` | `id` | PK | Primary key |
| `scheduled_sessions_institution_id_unique` | `(institution_id, id)` | UNIQUE | Tenant-safe PK lookup |
| `scheduled_sessions_offering_date_time_unique` | `(institution_id, subject_offering_id, date, start_time)` | UNIQUE | Duplicate guard |
| `scheduled_sessions_institution_date_idx` | `(institution_id, date)` | INDEX | Date-range queries within tenant |

### scheduled_session_teachers

| Name | Columns | Type | Purpose |
|------|---------|------|---------|
| `scheduled_session_teachers_pkey` | `id` | PK | Primary key |
| `scheduled_session_teachers_institution_id_unique` | `(institution_id, id)` | UNIQUE | Tenant-safe PK lookup |
| `scheduled_session_teachers_session_membership_unique` | `(institution_id, scheduled_session_id, institution_membership_id)` | UNIQUE | Prevent duplicate teacher on session |
| `scheduled_session_teachers_institution_membership_idx` | `(institution_id, institution_membership_id)` | INDEX | Teacher timetable lookup |

**Redundant indexes removed:**
- `scheduled_sessions_institution_offering_idx` — subsumed by the prefix of `scheduled_sessions_offering_date_time_unique`
- `scheduled_sessions_institution_status_idx` — low value because every list query has a mandatory date window; status filtering after bounded date scan is sufficient
- `scheduled_session_teachers_institution_session_idx` — subsumed by the prefix of `scheduled_session_teachers_session_membership_unique`

---

## 31. Redundancy Audit

| Column | Derivable? | Decision |
|--------|-----------|----------|
| `institution_id` on sessions | Yes, via subject_offerings | **STORED** — required for tenant-safe FK pattern |
| `institution_id` on teachers | Yes, via session | **STORED** — required for tenant-safe FK pattern |
| All academic data | Yes, via subject_offerings chain | **NOT STORED** — derived via JOINs in enriched response |

---

## 32. DB vs Service Invariants

| Invariant | Layer | Rationale |
|-----------|-------|-----------|
| `institution_id NOT NULL` | DB | Tenant safety |
| `subject_offering_id NOT NULL` | DB | Referential integrity |
| `date NOT NULL` | DB | Core data |
| `start_time NOT NULL` | DB | Core data |
| `end_time NOT NULL` | DB | Core data |
| `status IN ('scheduled', 'cancelled')` | DB | Domain constraint |
| `start_time < end_time` | DB | Time range invariant |
| Teacher uniqueness per session | DB | Prevent duplicates |
| SubjectOffering active + date in term | Service | Requires offering + term load |
| Subject active | Service | Requires explicit check (no parent archive guard) |
| AcademicTerm active | Service | Requires explicit check (no parent archive guard) |
| AcademicCohort active | Service | Requires explicit check (no parent archive guard) |
| AcademicYear active | Service | Requires explicit check (no parent archive guard) |
| No cohort overlap | Service | Conflict query |
| No teacher overlap | Service | Set-based conflict query |
| Teacher has valid TeachingAssignment | Service | Bulk validation |
| Teacher membership is active | Service | Bulk validation |

---

## 33. Concurrency / Race Safety

**Two-layer concurrency strategy:**

**Layer 1: PostgreSQL advisory locks** prevent two concurrent operations from creating overlapping sessions for the same cohort or teacher.

**Layer 2: Row-level locking (SELECT FOR UPDATE)** serializes concurrent PATCH requests against the same session.

**Advisory lock domains:**
- `scheduled-session:cohort:<institutionId>:<YYYY-MM-DD>:<cohortId>`
- `scheduled-session:teacher:<institutionId>:<YYYY-MM-DD>:<membershipId>`

**Key construction:** `hashtextextended(domain_text, 0)` → 64-bit bigint → `pg_advisory_xact_lock(bigint)`

**Lock acquisition:** One set-based SQL statement for all domains (cohort + teachers), sorted by key.

**Row lock:** `SELECT scheduled_sessions FOR UPDATE` inside update transactions.

---

## 34. PostgreSQL Feature Decision

**Decision: No exclusion constraints in Build 3.0A.** Advisory locks + row-level locking are sufficient. `btree_gist` extension is not installed.

---

## 35. Migration Plan

**Expected migration: `0009`** (Drizzle-generated name with tool-chosen suffix)

Exact objects created:

### Tables (2):
1. `scheduled_sessions` — 11 columns
2. `scheduled_session_teachers` — 5 columns

### Primary Keys (2):
1. `scheduled_sessions_pkey` on `id`
2. `scheduled_session_teachers_pkey` on `id`

### Unique Indexes (4):
1. `scheduled_sessions_institution_id_unique` on `(institution_id, id)`
2. `scheduled_sessions_offering_date_time_unique` on `(institution_id, subject_offering_id, date, start_time)`
3. `scheduled_session_teachers_institution_id_unique` on `(institution_id, id)`
4. `scheduled_session_teachers_session_membership_unique` on `(institution_id, scheduled_session_id, institution_membership_id)`

### Regular Indexes (2):
1. `scheduled_sessions_institution_date_idx` on `(institution_id, date)`
2. `scheduled_session_teachers_institution_membership_idx` on `(institution_id, institution_membership_id)`

### Foreign Keys (5):
1. `scheduled_sessions` → `institutions(institution_id)` RESTRICT
2. `scheduled_sessions_institution_offering_fk` → `subject_offerings(institution_id, id)` RESTRICT
3. `scheduled_session_teachers` → `institutions(institution_id)` RESTRICT
4. `sst_institution_session_fk` → `scheduled_sessions(institution_id, id)` RESTRICT
5. `sst_institution_membership_fk` → `institution_memberships(institution_id, id)` RESTRICT

### Check Constraints (2):
1. `scheduled_sessions_status_check` — `status IN ('scheduled', 'cancelled')`
2. `scheduled_sessions_time_check` — `start_time < end_time`

No modifications to existing tables.

---

## 36. Permission Source Audit

| Index | Key | Resource | Action |
|-------|-----|----------|--------|
| 19 | `timetable.read` | timetable | read |
| 20 | `timetable.manage` | timetable | manage |

**Role mappings:**

| Role | timetable.read | timetable.manage |
|------|---------------|-----------------|
| student | ✓ | ✗ |
| teacher | ✓ | ✗ |
| admin | ✓ | ✓ |

---

## 37. Timetable Permission Decision

**Decision: Reuse existing `timetable.read` and `timetable.manage`.** No new permissions required.

---

## 38. Student Access Model

**Server-scoped, no role-name check.** A read-only caller sees sessions where their membership has an active OfferingEnrollment for the session's subject offering:

```
current membership
  → offering_enrollments (institution_membership_id = caller, status = 'active')
    → subject_offering_id
      → scheduled_sessions (subject_offering_id = offering)
```

Only `active` offering_enrollments grant visibility. `completed` and `withdrawn` do NOT grant access.

---

## 39. Teacher Access Model

**Server-scoped, no role-name check.** A read-only caller sees sessions where their membership appears in `scheduled_session_teachers`:

```
current membership
  → scheduled_session_teachers (institution_membership_id = caller)
    → scheduled_session
```

A teacher only sees sessions they are explicitly attached to.

---

## 40. Admin Access Model

**`timetable.manage`:** Full same-tenant list/detail access. No participation filtering. Create, update, delete sessions.

---

## 41. Permission Prerequisite

**No.** New permissions are NOT required before Build 3.0A.

---

## 42. API Module Ownership

**Module: `scheduled-sessions`**

Path: `apps/api/src/modules/scheduled-sessions/`

Registered in `app.ts` after the teaching-assignment routes.

---

## 43. REST Endpoint Inventory

| Method | Path | Purpose | Permission |
|--------|------|---------|------------|
| `GET` | `/api/v1/scheduled-sessions` | List sessions (filtered, scoped, enriched) | `timetable.read` |
| `GET` | `/api/v1/scheduled-sessions/:id` | Get single session (enriched) | `timetable.read` |
| `POST` | `/api/v1/scheduled-sessions` | Create session with teachers | `timetable.manage` |
| `PATCH` | `/api/v1/scheduled-sessions/:id` | Update session | `timetable.manage` |
| `DELETE` | `/api/v1/scheduled-sessions/:id` | Delete session | `timetable.manage` |

---

## 44. List Filters

| Filter | Type | Required | Purpose |
|--------|------|----------|---------|
| `date` | `YYYY-MM-DD` | Conditional | Exact date match |
| `dateFrom` | `YYYY-MM-DD` | Conditional | Start of date range |
| `dateTo` | `YYYY-MM-DD` | Conditional | End of date range |
| `subjectOfferingId` | `uuid` | No | Offering schedule |
| `academicCohortId` | `uuid` | No | Cohort schedule |
| `teacherMembershipId` | `uuid` | No | Teacher schedule |
| `status` | `z.enum(["scheduled", "cancelled"]).optional()` | No | Filter by status |
| `limit` | `integer, min 1, default 50, max 200` | No | Page size |
| `offset` | `integer, min 0, default 0` | No | Offset |

**Mandatory date window:** Every list request requires either `date` OR (`dateFrom` + `dateTo`). Entity filters NEVER replace date bounds. Filters must never broaden caller scope.

---

## 45. Range / Pagination

**Date range rules:**

A. `date` cannot coexist with `dateFrom`/`dateTo`
B. `dateFrom` and `dateTo` must appear together
C. `dateFrom <= dateTo`
D. **`inclusiveDays = (dateTo - dateFrom) + 1`; allowed: `inclusiveDays <= 90`** (equivalent: `difference <= 89 calendar days`)
E. Missing date/date-range → 400

**Pagination:**
- `limit`: default 50, max 200
- `offset`: default 0, non-negative
- Repository fetches `limit + 1` rows
- Response returns at most `limit` rows
- `hasMore = fetchedRows.length > limit`
- No COUNT(*) required

**Response:**
```json
{
  "scheduledSessions": [...],
  "limit": 50,
  "offset": 0,
  "hasMore": true
}
```

---

## 46. Ordering

```
ORDER BY date ASC, start_time ASC, id ASC
```

---

## 47. Response Schema

**Self-sufficient enriched response — no academics.read required:**

```typescript
ScheduledSessionResponse {
  id: string (uuid)
  institutionId: string (uuid)
  subjectOfferingId: string (uuid)
  date: string (YYYY-MM-DD)
  startTime: string (HH:MM)
  endTime: string (HH:MM)
  location: string | null
  notes: string | null          // PUBLIC session note, visible to all timetable.read consumers
  status: "scheduled" | "cancelled"

  subject: {
    id: string
    code: string | null
    name: string
  }

  cohort: {
    id: string
    name: string
  }

  term: {
    id: string
    name: string
  }

  academicYear: {
    id: string
    name: string
  }

  teachers: Array<{
    membershipId: string
    displayName: string | null
    avatarUrl: string | null
  }>

  createdAt: string (datetime)
  updatedAt: string (datetime)
}
```

**Privacy:** Teacher display identity exposed only because the teacher is assigned to that concrete visible session. No email, phone, applicationUserId, authUserId, role list, or permissions.

**Notes semantics:** `notes` is a PUBLIC timetable note visible to all consumers who can access the session. NOT private admin remarks.

---

## 48. Create Schema

```typescript
CreateScheduledSessionRequest {
  subjectOfferingId: string (uuid)     // required
  date: string (YYYY-MM-DD)           // required, strict civil date
  startTime: string (HH:MM)           // required, 24-hour
  endTime: string (HH:MM)             // required, 24-hour
  teacherMembershipIds?: string[]      // optional, max 10, UUID[], deduplicated
  location?: string | null             // optional, trim, max 255, blank→null
  notes?: string | null                // optional, trim, max 2000, blank→null
}
```

**Not in body:** `institutionId` (from tenant context), `status` (server defaults to "scheduled").

**teacherMembershipIds:** Optional, default effective `[]`, max 10, deduplicated server-side (normalized, not rejected).

---

## 49. Update Schema

```typescript
UpdateScheduledSessionRequest {
  date?: string (YYYY-MM-DD)
  startTime?: string (HH:MM)
  endTime?: string (HH:MM)
  teacherMembershipIds?: string[]      // optional, max 10, UUID[], deduplicated
  location?: string | null
  notes?: string | null
  status?: "scheduled" | "cancelled"
}
```

**PATCH semantics:**
- `teacherMembershipIds: undefined` → teacher set unchanged
- `teacherMembershipIds: []` → replace with zero teachers
- `teacherMembershipIds: [uuid, ...]` → replace entire set

**PATCH classification:**
- **Metadata-only:** only `location`/`notes` changed — no scheduling validation
- **Cancellation:** `status: "cancelled"` — no conflict check
- **Scheduling-affecting:** date/time/teachers changed, or `cancelled → scheduled` — full validation

**Response:** POST/PATCH return the same enriched `ScheduledSessionResponse`.

---

## 50. Delete / Cancel Contract

**RESTRICT FK + explicit service-level child deletion. No database CASCADE.**

DELETE transaction:
1. Resolve same-tenant session
2. Delete `scheduled_session_teachers` for session
3. Delete `scheduled_sessions` row
4. Commit

---

## 51. Domain Error Inventory

**Existing codes reused where semantically correct:**

| Code | HTTP | Source | Trigger |
|------|------|--------|---------|
| `SUBJECT_OFFERING_NOT_FOUND` | 404 | existing | Referenced offering does not exist |
| `SUBJECT_OFFERING_INACTIVE` | 409 | existing | Referenced offering is archived |
| `ACADEMIC_TERM_NOT_FOUND` | 404 | existing | Term not found via offering chain |
| `ACADEMIC_YEAR_NOT_FOUND` | 404 | existing | Year not found via term chain |
| `ACADEMIC_COHORT_NOT_FOUND` | 404 | existing | Cohort not found via offering chain |
| `SUBJECT_NOT_FOUND` | 404 | existing | Subject not found via offering chain |
| `TEACHING_ASSIGNMENT_NOT_FOUND` | 404 | existing | Teacher lacks valid assignment for offering |
| `INSTITUTION_MEMBERSHIP_NOT_FOUND` | 404 | existing | Referenced membership does not exist |
| `INSTITUTION_MEMBERSHIP_INACTIVE` | 409 | existing | Referenced membership is not active |
| `ACADEMIC_ARCHIVED_PARENT` | 409 | existing | Archived parent in active scheduled state |

**New codes (new error classes in `app-errors.ts`):**

| Code | HTTP | Trigger |
|------|------|---------|
| `SCHEDULED_SESSION_NOT_FOUND` | 404 | GET/PATCH/DELETE for nonexistent or inaccessible ID |
| `SCHEDULED_SESSION_TIME_RANGE_INVALID` | 400 | startTime >= endTime |
| `SCHEDULED_SESSION_DATE_RANGE_MISSING` | 400 | Neither date nor dateFrom+dateTo provided |
| `SCHEDULED_SESSION_DATE_RANGE_EXCEEDS_MAX` | 400 | Inclusive days > 90 |
| `SCHEDULED_SESSION_DATE_RANGE_INVALID` | 400 | dateFrom > dateTo |
| `SCHEDULED_SESSION_DATE_RANGE_CONFLICT` | 400 | date + dateFrom/dateTo both provided |
| `SCHEDULED_SESSION_OUTSIDE_TERM` | 409 | Session date not within term date range |
| `SCHEDULED_SESSION_COHORT_CONFLICT` | 409 | Overlapping session for same cohort |
| `SCHEDULED_SESSION_TEACHER_CONFLICT` | 409 | Overlapping session for same teacher |
| `SCHEDULED_SESSION_DUPLICATE` | 409 | Same offering + date + start_time (unique constraint violation) |

**Modified file:** `apps/api/src/lib/errors/app-errors.ts` — add 10 new error classes.

---

## 52. Repository Architecture

```
apps/api/src/modules/scheduled-sessions/
  scheduled-session.repository.ts  — Database queries
  scheduled-session.service.ts     — Business logic + conflict detection + locks
  scheduled-session.routes.ts      — Fastify route handlers
```

Plus test files:
```
  scheduled-session.repository.unit.test.ts
  scheduled-session.service.unit.test.ts
  scheduled-session.http.integration.test.ts
  scheduled-session.live-db.integration.test.ts
```

**Schema ownership:** Dedicated file `packages/shared/src/schemas/scheduled-session.schema.ts`. Exported from `packages/shared/src/index.ts`. No modification to `participation.schema.ts`. No API-local duplicate.

---

## 53. Conflict Query Design

### Cohort overlap query (within advisory lock):

```sql
SELECT EXISTS (
  SELECT 1
  FROM scheduled_sessions ss
  JOIN subject_offerings so ON ss.subject_offering_id = so.id
  WHERE ss.institution_id = $1
    AND so.academic_cohort_id = $2
    AND ss.date = $3
    AND ss.status = 'scheduled'
    AND ss.id != $4
    AND ss.start_time < $6
    AND ss.end_time > $5
)
```

### Teacher overlap query (set-based, within advisory lock):

```sql
SELECT sst.institution_membership_id
FROM scheduled_sessions ss
JOIN scheduled_session_teachers sst ON ss.id = sst.scheduled_session_id
WHERE ss.institution_id = $1
  AND sst.institution_membership_id = ANY($2::uuid[])
  AND ss.date = $3
  AND ss.status = 'scheduled'
  AND ss.id != $4
  AND ss.start_time < $6
  AND ss.end_time > $5
```

Returns conflicting membership IDs.

---

## 54. Transaction Strategy

### CREATE transaction:

1. Load same-tenant offering + subject + term + year + cohort context
2. Validate CURRENT active-reference rules (all 4 entities must be active)
3. Validate date in term bounds
4. Normalize teacherMembershipIds
5. Bulk validate all teacher memberships (1 query)
6. Bulk validate TeachingAssignments (1 query)
7. Build cohort + teacher lock domains
8. Acquire all advisory locks in one set-based statement, sorted by key
9. Cohort overlap query
10. Set-based teacher overlap query
11. Insert scheduled session
12. Bulk insert session teacher rows if non-empty
13. Return enriched response
14. Commit

### UPDATE transaction:

1. SELECT same-tenant session FOR UPDATE
2. Build final effective state
3. Classify patch: metadata-only / cancellation / scheduling-affecting
4. **Metadata-only (only location/notes):** skip steps 5–9, update row, commit
5. **Cancellation (→ cancelled):** skip overlap checks, update row, commit
6. Load required context
7. If teacher set supplied: normalize and bulk validate new teachers
8. If final scheduled state AND scheduling-affecting: validate active academic references + term bounds
9. Build/acquire NEW conflict-domain advisory locks
10. Cohort overlap excluding self
11. Teacher overlap excluding self
12. Update session
13. If teacher set supplied: delete old + bulk insert new teacher rows
14. Return enriched response
15. Commit

**Cancelled session teacher validation:** If `teacherMembershipIds` IS supplied on a cancelled session: validate newly supplied set (same-tenant membership must exist, active membership + current TeachingAssignment required). Existing unchanged historical teacher links are NOT revalidated.

### DELETE transaction:

1. Resolve same-tenant session
2. DELETE scheduled_session_teachers
3. DELETE scheduled_sessions
4. Commit

No CASCADE.

---

## 55. Active / Archived Reference Rules

**Source-truth audit result:** Parent services (Subject, AcademicTerm, AcademicCohort, AcademicYear) do NOT prevent archiving while active SubjectOfferings reference them. The archived-parent guard is unidirectional only.

**Therefore, Build 3.0A MUST explicitly check CURRENT statuses:**

For effective scheduled state (create, reactivate, reschedule):

| Reference | Required Status | Why |
|-----------|----------------|-----|
| SubjectOffering | `active` | Direct reference |
| Subject | `active` | No parent archive guard exists |
| AcademicTerm | `active` | No parent archive guard exists |
| AcademicCohort | `active` | No parent archive guard exists |
| AcademicYear | `active` | No parent archive guard exists |

Date must also be within term date range.

**Historical update policy:**

| Operation | Allowed? | Condition |
|-----------|----------|-----------|
| READ | Always | According to timetable access scope |
| Metadata-only (notes/location) | Always | No scheduling validation needed |
| scheduled → cancelled | Always | No conflict check |
| cancelled → scheduled | No | Requires all active references |
| date/time rescheduling | No | Requires all active references |
| teacher-set changes creating active state | No | Requires all active references |
| DELETE | Yes | For timetable.manage, if no future FK blocks |

---

## 56. Cross-Tenant Semantics

- `institutionId` extracted from authenticated tenant context, never from request body
- All queries include `WHERE institution_id = $tenantId`
- All FKs are composite with `institution_id` as leading column

---

## 57. API Query Budgets

### GET /scheduled-sessions (list):

| Step | Query |
|------|-------|
| 1 | Authorized + filtered + ordered + limit+1 session rows JOINed SubjectOffering + Subject + AcademicTerm + AcademicYear + AcademicCohort, with caller scope embedded via EXISTS predicate (1 query) |
| 2 | Bulk teacher display identities for returned page session IDs (1 query) |

**= 2 bounded queries. No N+1. No separate authorization query.**

**Set-based caller scope predicate (embedded in Query 1):**

```sql
WHERE ss.institution_id = :tenant
AND (
  EXISTS (
    SELECT 1 FROM offering_enrollments oe
    WHERE oe.institution_id = :tenant
      AND oe.institution_membership_id = :callerMembershipId
      AND oe.subject_offering_id = ss.subject_offering_id
      AND oe.status = 'active'
  )
  OR EXISTS (
    SELECT 1 FROM scheduled_session_teachers sst_self
    WHERE sst_self.institution_id = :tenant
      AND sst_self.scheduled_session_id = ss.id
      AND sst_self.institution_membership_id = :callerMembershipId
  )
)
```

`timetable.manage` bypasses this predicate but remains tenant-scoped.

### GET /scheduled-sessions/:id (detail):

| Step | Query |
|------|-------|
| 1 | Scoped context row with caller-access EXISTS predicate (1 query) — returns 404 if unknown/inaccessible |
| 2 | Teacher enrichment (1 query) |

**= 2 bounded queries. Anti-enumeration safe (404 for inaccessible).**

### POST /scheduled-sessions (create):

| Step | Query |
|------|-------|
| 1 | Context load (offering + subject + term + year + cohort) |
| 2 | Bulk membership validation |
| 3 | Bulk TeachingAssignment validation |
| 4 | Advisory lock acquisition (1 SQL statement) |
| 5 | Cohort overlap |
| 6 | Teacher overlap (set-based) |
| 7 | Session insert |
| 8 | Teacher bulk insert |

### PATCH /scheduled-sessions/:id (update):

| Step | Query |
|------|-------|
| 1 | SELECT FOR UPDATE |
| 2 | Context load (if scheduling-affecting) |
| 3 | Bulk membership validation (if teacher set supplied + scheduling-affecting) |
| 4 | Bulk TeachingAssignment validation (if teacher set supplied + scheduling-affecting) |
| 5 | Advisory locks (1 SQL statement, if scheduling-affecting) |
| 6 | Cohort overlap (if scheduling-affecting) |
| 7 | Teacher overlap (if scheduling-affecting) |
| 8 | Session update |
| 9 | Teacher delete old (if teacher set supplied) |
| 10 | Teacher bulk insert (if teacher set supplied) |

Metadata-only: steps 2–7 skipped.

### DELETE /scheduled-sessions/:id:

| Step | Query |
|------|-------|
| 1 | Session resolve |
| 2 | Teacher links delete |
| 3 | Session delete |

**= 3 bounded queries.**

---

## 58. Expected Scale

~3,200 sessions per year per institution. ~16,000 over 5 years. Acceptable volume.

---

## 59. Performance Risks

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| Unbounded list queries | Medium | Mandatory date filter + limit |
| Conflict detection | Low | Indexes on (institution, date) + unique constraint prefix |
| Advisory lock contention | Low | Granular per-cohort/teacher locks |

---

## 60. Frontend Future Route Architecture

**Deferred to Build 3.0B audit.** Known constraint: students do NOT have `academics.read`. Route must not be placed under `academics.read`-gated shell. Potential: `/timetable` (top-level).

---

## 61. Desktop Timetable UX

**Future (Build 3.0B):** Week grid view. React + CSS Grid.

---

## 62. Mobile Timetable UX

**Future (Build 3.0B):** Day/agenda view.

---

## 63. Time Grid / Period Decision

**Decision: Free time values per session.** No predefined period table.

---

## 64. Seven-Day Week Support

**Decision: Support all 7 weekdays.**

---

## 65. Holiday Compatibility

**Decision: Not implemented in Build 3.0A.**

---

## 66. Future Exception Model

**Decision: Basic status only in Build 3.0A.** Future exceptions can add new status values (requiring DB CHECK migration) or use a separate table.

---

## 67. Audit Compatibility

**Decision: No audit logging in Build 3.0A.**

---

## 68. Notification Boundary

**Out of scope.**

---

## 69. Attendance Boundary

**Out of scope.** Forward compatibility ensured. No DB test for future FK.

---

## 70. Assignment / Assessment Boundary

**Out of scope.**

---

## 71. Proposed File Architecture

```
packages/database/src/schema/scheduled-sessions.ts          — NEW
packages/database/src/schema/scheduled-session-teachers.ts   — NEW
packages/database/src/schema/index.ts                        — MODIFY (add exports)
packages/shared/src/schemas/scheduled-session.schema.ts      — NEW (dedicated)
packages/shared/src/index.ts                                  — MODIFY (add exports)
packages/database/drizzle/0009_<suffix>.sql                   — NEW (Drizzle-generated)

apps/api/src/modules/scheduled-sessions/
  scheduled-session.repository.ts  — NEW
  scheduled-session.service.ts     — NEW
  scheduled-session.routes.ts      — NEW

apps/api/src/lib/errors/app-errors.ts — MODIFY (add 10 error classes)
apps/api/src/app.ts                   — MODIFY (register routes)
```

---

## 72. File Size Plan

| File | Estimated Lines | Limit |
|------|----------------|-------|
| `scheduled-sessions.ts` (schema) | ~80 | <300 |
| `scheduled-session-teachers.ts` (schema) | ~50 | <300 |
| `scheduled-session.schema.ts` (shared) | ~100 | <300 |
| `scheduled-session.repository.ts` | ~200 | <300 |
| `scheduled-session.service.ts` | ~250 | <300 |
| `scheduled-session.routes.ts` | ~150 | <300 |
| `app-errors.ts` (modify) | +60 (~486 total) | <600 |
| Migration SQL | ~100 | <300 |

If `scheduled-session.service.ts` approaches 300 lines, extract helpers:
- `scheduled-session-conflicts.ts` (conflict queries)
- `scheduled-session-locks.ts` (advisory lock logic)

---

## 73. DB Test Plan

| # | Scenario |
|---|----------|
| 1 | scheduled_sessions: institution_id FK → institutions RESTRICT |
| 2 | scheduled_sessions: subject_offering_id FK → subject_offerings RESTRICT |
| 3 | scheduled_session_teachers: institution_id FK → institutions RESTRICT |
| 4 | scheduled_session_teachers: scheduled_session_id FK → scheduled_sessions RESTRICT |
| 5 | scheduled_session_teachers: institution_membership_id FK → institution_memberships RESTRICT |
| 6 | scheduled_sessions: status CHECK constraint |
| 7 | scheduled_sessions: time CHECK constraint (start < end) |
| 8 | scheduled_sessions: unique constraint (offering+date+start_time) |
| 9 | scheduled_session_teachers: unique constraint (session+membership) |
| 10 | Direct parent DELETE with child teacher rows: RESTRICT failure |
| 11 | scheduled_sessions: tenant-safe PK lookup uses index |
| 12 | scheduled_session_teachers: tenant-safe PK lookup uses index |
| 13 | scheduled_sessions: date-range query uses date index |
| 14 | scheduled_session_teachers: membership lookup uses membership index |

**= ~14 DB tests** (schema-level: FKs, CHECKs, unique, indexes, RESTRICT)

---

## 74. Service Test Plan

| # | Scenario |
|---|----------|
| 1 | Create — success (no conflicts, no teachers) |
| 2 | Create — success with teachers |
| 3 | Create — offering not found |
| 4 | Create — offering archived |
| 5 | Create — subject archived (no parent archive guard) |
| 6 | Create — term archived (no parent archive guard) |
| 7 | Create — cohort archived (no parent archive guard) |
| 8 | Create — date outside term bounds |
| 9 | Create — cohort conflict detected |
| 10 | Create — teacher conflict detected (set-based) |
| 11 | Create — teacher membership not found |
| 12 | Create — teacher membership inactive |
| 13 | Create — teacher lacks TeachingAssignment |
| 14 | Create — duplicate session (unique constraint) |
| 15 | Create — teacher deduplication |
| 16 | Update — metadata-only (notes/location, no validation) |
| 17 | Update — scheduled→cancelled (no conflict) |
| 18 | Update — cancelled→scheduled (full revalidation) |
| 19 | Update — date/time change (scheduling-affecting) |
| 20 | Update — teacher set replacement |
| 21 | Update — cohort conflict on new date |
| 22 | Update — teacher conflict on new date |
| 23 | Update — date outside term bounds |
| 24 | Update — cancelled metadata edit (no conflict, teacher validation if supplied) |
| 25 | Delete — success (service removes child links + session) |
| 26 | List — date range filter |
| 27 | List — default status (both scheduled + cancelled) |
| 28 | List — status filter |
| 29 | List — hasMore with limit+1 |
| 30 | Read-only scope — manage sees all |
| 31 | Read-only scope — student sees active-OE sessions only |
| 32 | Read-only scope — teacher sees assigned sessions only |
| 33 | Read-only scope — unrelated member sees empty |
| 34 | Read-only scope — completed/withdrawn OE no access |
| 35 | Read-only scope — filter cannot broaden scope |
| 36 | Read-only scope — union deduplication (OE + teacher link) |
| 37 | Tenant isolation — cross-tenant rejection |
| 38 | Response privacy — no PII fields |
| 39 | Historical update — metadata allowed on archived offering |
| 40 | Historical update — cancelled→scheduled blocked on archived |

**= ~40 service tests**

---

## 75. HTTP Test Plan

| # | Scenario |
|---|----------|
| 1 | POST — 201 success |
| 2 | POST — 401 unauthorized |
| 3 | POST — 403 no timetable.manage |
| 4 | POST — 409 cohort conflict |
| 5 | POST — 409 teacher conflict |
| 6 | POST — 400 validation error (missing required field) |
| 7 | POST — 400 invalid date format |
| 8 | POST — 400 invalid time format |
| 9 | POST — 400 startTime >= endTime |
| 10 | POST — 400 teacherMembershipIds > 10 |
| 11 | POST — 400 location max length exceeded |
| 12 | POST — 400 notes max length exceeded |
| 13 | GET list — 200 success with date filter |
| 14 | GET list — 400 missing date filter |
| 15 | GET list — 400 date range exceeds 90 days (91 inclusive) |
| 16 | GET list — 400 only dateFrom without dateTo |
| 17 | GET list — 400 date + dateFrom together |
| 18 | GET list — 400 dateFrom > dateTo |
| 19 | GET list — 200 exactly 90 calendar days (allowed) |
| 20 | GET list — pagination (limit, offset, hasMore) |
| 21 | GET list — 400 limit > 200 |
| 22 | GET list — scoped to caller (read-only student) |
| 23 | GET list — scoped to caller (read-only teacher) |
| 24 | GET list — default status returns both |
| 25 | GET detail — 200 success (enriched) |
| 26 | GET detail — 404 not found or inaccessible |
| 27 | GET detail — enriched contains subject/cohort/term/year/teachers |
| 28 | PATCH — 200 success |
| 29 | PATCH — 403 no timetable.manage |
| 30 | PATCH — 409 conflict on reactivation |
| 31 | DELETE — 204 success |
| 32 | DELETE — 403 no timetable.manage |
| 33 | Tenant isolation — cross-tenant 404 |

**= ~33 HTTP tests**

---

## 76. Permission Test Plan

| # | Scenario |
|---|----------|
| 1 | timetable.read — can GET list (scoped) |
| 2 | timetable.read — can GET by ID (scoped) |
| 3 | timetable.read — cannot POST |
| 4 | timetable.read — cannot PATCH |
| 5 | timetable.read — cannot DELETE |
| 6 | timetable.manage — can GET list (full) |
| 7 | timetable.manage — can POST |
| 8 | timetable.manage — can PATCH |
| 9 | timetable.manage — can DELETE |
| 10 | No permission — 403 on all endpoints |
| 11 | timetable.read-only student renders without academics.read |
| 12 | timetable.read-only teacher renders without academics.read |

**= ~12 permission tests**

---

## 77. Tenant Security Tests

| # | Scenario |
|---|----------|
| 1 | Tenant A creates — Tenant B cannot read |
| 2 | Tenant A creates — Tenant B cannot update |
| 3 | Tenant A creates — Tenant B cannot delete |
| 4 | Tenant A uses Tenant B offering — FK rejection |
| 5 | Tenant A assigns Tenant B teacher — FK rejection |
| 6 | Tenant A lists — only Tenant A returned |

**= ~6 tenant tests**

---

## 78. Conflict Tests

| # | Scenario |
|---|----------|
| 1 | No conflict — different dates |
| 2 | No conflict — same date, non-overlapping times |
| 3 | No conflict — adjacent times (end=start) |
| 4 | Cohort conflict — same cohort, overlapping |
| 5 | Teacher conflict — same teacher, overlapping |
| 6 | No teacher conflict — different teachers |
| 7 | Conflict excludes self on update |
| 8 | Cancelled excluded from conflict |

**= ~8 conflict tests**

---

## 79. Historical Tests

| # | Scenario |
|---|----------|
| 1 | Archived term sessions readable |
| 2 | Archived offering sessions readable |
| 3 | Cannot create for archived offering |
| 4 | Cannot create outside term bounds |
| 5 | Teacher remains after TeachingAssignment deleted |
| 6 | scheduled→cancelled allowed on archived |
| 7 | cancelled→scheduled blocked on archived |
| 8 | Metadata edit allowed on archived |

**= ~8 historical tests**

---

## 80. Frontend Test Impact

**NONE.** Build 3.0A is DB + API only.

---

## 81. Baseline

| Gate | Current | After 3.0A (Expected) |
|------|---------|----------------------|
| Web | 820/820 | 820/820 (unchanged) |
| API | 715/715 | ~800/800 (+85 new) |
| DB | 132/132 | ~146/146 (+14 new) |
| **Total** | **1667/1667** | **~1746/1746** |

---

## 82. Validation Plan

| Gate | Command | Expected |
|------|---------|----------|
| DB tests | `pnpm db:test` | ~146/146 |
| API tests | `pnpm test` (apps/api) | ~800/800 |
| Typecheck | 4 packages | All PASS |
| Lint | 4 packages | All PASS |
| Build | 4 packages | All PASS |
| db:generate | `pnpm db:generate` | Clean (2 new tables) |
| db:check | `pnpm db:check` | PASS |
| db:migrate | `pnpm db:migrate` | 1 applied, 9 skipped |

**Migration workflow:**
1. Modify Drizzle schema (2 new files)
2. `pnpm db:generate` — creates exactly one 0009 migration
3. Inspect migration SQL
4. `pnpm db:check` — PASS
5. `pnpm db:migrate` — 1 applied, 9 skipped, 0 failed
6. Run DB tests
7. `pnpm db:generate` — no schema changes, no 0010
8. `pnpm db:migrate` — 0 applied, 10 skipped, 0 failed

---

## 83. Backend Impact

**New module:** `apps/api/src/modules/scheduled-sessions/` (3 source files + 4 test files)

**Modified files:**
- `apps/api/src/app.ts` — register routes (1 line)
- `apps/api/src/lib/errors/app-errors.ts` — add 10 error classes (~60 lines)
- `packages/shared/src/index.ts` — add exports from new schema file (~5 lines)

**New file:** `packages/shared/src/schemas/scheduled-session.schema.ts` (~100 lines)

---

## 84. Database Impact

**New tables:** `scheduled_sessions` (11 columns) + `scheduled_session_teachers` (5 columns)

**New objects:**
- 2 PKs
- 4 unique indexes
- 2 regular indexes
- 5 FKs
- 2 CHECK constraints

**Migration:** 0009

**No changes to existing tables.**

---

## 85. Permission Catalog Impact

**None.** Reuses existing `timetable.read` and `timetable.manage`.

---

## 86. Dependencies

**Production:** 0
**Dev:** 0

No new npm packages required.

---

## 87. Localization

**None.** English/LTR only.

---

## 88. RLS / Realtime

**Out of scope.**

---

## 89. Risks

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Advisory lock contention | Low | Low | Granular per-cohort/teacher locks |
| Hash collision | Very Low | Low | Harmless extra serialization |
| Enriched JOIN performance | Low | Low | Bounded by date window |

---

## 90. Remaining Decisions

**NONE.** All 43 correction items resolved:

- ✅ Dedicated shared schema file (`scheduled-session.schema.ts`)
- ✅ Error catalog impact included (`app-errors.ts` modified)
- ✅ Active reference validation explicit (all 4 parent statuses checked)
- ✅ Metadata-only PATCH bypasses scheduling validation
- ✅ Cancelled teacher validation frozen
- ✅ Set-based caller scope in main query (EXISTS predicate)
- ✅ 2-query list/detail enrichment
- ✅ Public notes semantics frozen
- ✅ Strict HH:MM transport format
- ✅ Strict YYYY-MM-DD date format
- ✅ Exact hashtextextended advisory lock SQL
- ✅ One set-based lock acquisition statement
- ✅ Corrected create/update/delete transactions
- ✅ Exact 5-FK inventory
- ✅ Redundant indexes removed (3 removed)
- ✅ Duplicate guard behavior frozen
- ✅ Exact migration counts (1 applied, 9 skipped)
- ✅ Corrected HTTP tests (no invalid POST cases)
- ✅ DB test ownership clarified (schema-level only)
- ✅ Exact 92-section numbering (no section 93)
- ✅ Frontend build sequence corrected (3.0B = all read consumers)
- ✅ Response self-sufficiency invariant
- ✅ Response query tests with null cases
- ✅ Read scope union deduplication
- ✅ Filter authorization tests
- ✅ Query contract type details frozen

---

## 91. Final Recommendation

READY FOR BUILD 3.0A — TIMETABLE & SCHEDULING FOUNDATION

---

## 92. Stop Confirmation

Build 3.0A Timetable & Scheduling Foundation PLAN is ready for external review.
No timetable implementation, backend route implementation, database migration, frontend timetable UI, attendance, grades, assignments, assessments, notifications, RLS, Realtime, OAuth, Capacitor, localization, permission migration, or database migration was started.

STOP.

Do not implement Build 3.0A yet.
