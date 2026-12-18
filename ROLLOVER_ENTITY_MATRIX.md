# Rollover Entity Matrix — Phase 4 Prompt 2

**Source:** Master Architecture + Actual Repository Schema  
**Status:** Authoritative — implementation must follow this matrix exactly

---

## Entity Classification

| Entity | Classification | Rationale |
|--------|----------------|-----------|
| **AcademicYear** | `PRESERVE_ONLY` (source) / `DESTINATION_TARGET` (destination) | Source year preserved; destination year pre-exists as UPCOMING |
| **AcademicTerm** | `PRESERVE_ONLY` (source) / `CLONE_IF_SOURCE_REQUIRES` (destination) | Source terms preserved; destination terms must exist or be created per institution calendar |
| **AcademicProgram** | `PRESERVE_ONLY` | Durable structure — not year-scoped |
| **AcademicLevel** | `PRESERVE_ONLY` | Durable ordered structure — not year-scoped |
| **AcademicCohort** | `PROGRESS` | Core rollover entity — progresses to next level in destination year |
| **Subject** | `PRESERVE_ONLY` | Durable curriculum definition — not year-scoped |
| **SubjectOffering** | `CLONE_IF_SOURCE_REQUIRES` (destination) | Historical offerings preserved; new destination offerings created for destination terms/cohorts |
| **AcademicEnrollment** | `DO_NOT_COPY` / `RECREATE` | Student enrollment in destination cohorts via normal enrollment process |
| **Grades** | `DO_NOT_COPY` | Historical — must remain attached to source year |
| **Attendance** | `DO_NOT_COPY` | Historical — must remain attached to source year |
| **AssignmentSubmission** | `DO_NOT_COPY` | Historical — must remain attached to source year |
| **AssessmentAttempt** | `DO_NOT_COPY` | Historical — must remain attached to source year |
| **Notification** | `DO_NOT_COPY` | Historical |
| **AuditLog** | `DO_NOT_COPY` | Historical — rollover creates its own audit event |
| **TeachingAssignment** | `RECREATE` | Teacher assignments are year-scoped — new assignments in destination |

---

## Detailed Rules

### AcademicYear
| Aspect | Rule |
|--------|------|
| Source eligibility | `lifecycle_status = 'current'` (only current year can be rolled over) |
| Destination eligibility | `lifecycle_status = 'upcoming'` AND `start_date > source.end_date` AND same institution |
| Post-rollover source | `lifecycle_status = 'closed'` (automatic via lifecycle transition) |
| Post-rollover destination | `lifecycle_status = 'current'` (automatic via lifecycle transition) |
| Cross-institution | BLOCKED (RLS + service validation) |
| Duplicate rollover | BLOCKED by unique constraint on (source_year_id, destination_year_id) |

### AcademicTerm
| Aspect | Rule |
|--------|------|
| Source terms | `PRESERVE_ONLY` — never modified, never moved |
| Destination terms | Must exist before rollover execution (institution calendar prerequisite) |
| Term mapping | By `sequence` (1→1, 2→2, 3→3) — stable ordinal mapping |
| Name matching | NOT used — terms may have different names/localization |
| Incompatible structures | Blocker in preview (e.g., source has 3 terms, destination has 2) |

### AcademicProgram
| Aspect | Rule |
|--------|------|
| Classification | `PRESERVE_ONLY` — durable institution structure |
| Rollover action | None — programs persist across years |

### AcademicLevel
| Aspect | Rule |
|--------|------|
| Classification | `PRESERVE_ONLY` — durable ordered structure |
| Ordering | By `sequence` within program (1, 2, 3...) |
| Progression | `current_level.sequence + 1` within same program |
| Final level | `sequence = max(sequence)` for program → graduation/completion |
| Cross-program | BLOCKED — cohort never changes program |

### AcademicCohort — PROGRESS (Core Rollover Entity)
| Aspect | Rule |
|--------|------|
| Progression trigger | Rollover execution from current → upcoming year |
| Level progression | Within same program: `current_level.sequence + 1` |
| Program preservation | Cohort keeps same `academic_program_id` |
| Final level behavior | Cohort marked `status = 'archived'` (graduation/completion), no destination cohort created |
| Missing next level | Blocker — cannot progress if no level exists at sequence + 1 |
| Historical context | Source cohort preserved with original level/program; destination cohort is NEW entity |
| Membership | Academic enrollments NOT copied — students enroll via normal process in destination |
| Parent cohort | Preserved as-is in source; destination cohort has `parent_cohort_id = null` |
| Capacity | Carried forward to destination cohort (if source had capacity) |
| Name | Carried forward (e.g., "Grade 10-A" → "Grade 11-A") |

### SubjectOffering — CLONE_IF_SOURCE_REQUIRES (Destination)
| Aspect | Rule |
|--------|------|
| Source offerings | `PRESERVE_ONLY` — `academic_term_id` never changed |
| Destination offerings | NEW rows created for each destination term/cohort combination |
| Fields carried forward | `subject_id`, `academic_cohort_id` (mapped to destination cohort), structural metadata |
| Term mapping | By `sequence`: source term.sequence → destination term.sequence |
| Cohort mapping | Source cohort → destination progressed cohort (1:1) |
| Teacher assignment | NOT carried forward — new assignments created in destination year |
| Runtime fields NOT copied | `status` (resets to 'active'), historical counters, teacher assignments |
| Duplicate prevention | `(institution_id, academic_term_id, subject_id, academic_cohort_id)` unique index enforced |
| Existing destination offering | Reused if match found (same subject + term + cohort) — no duplicate |
| Preconfigured destination | Mixed state handled — manual offerings preserved, missing ones created |

### TeachingAssignment
| Aspect | Rule |
|--------|------|
| Classification | `RECREATE` — new assignments in destination year |
| Source | Preserved as historical |
| Destination | Created when admin sets up destination year schedule |

### AcademicEnrollment
| Aspect | Rule |
|--------|------|
| Classification | `RECREATE` via normal enrollment process |
| Rollover action | None — students enroll in destination cohorts normally |

### Historical Data (All DO_NOT_COPY)
| Entity | Rule |
|--------|------|
| Grades | Preserved attached to source year/term/offering |
| Attendance | Preserved attached to source year/term/offering |
| AssignmentSubmission | Preserved |
| AssessmentAttempt | Preserved |
| GradeEntry/GradeItem | Preserved |
| Notification | Preserved |
| AuditLog | Preserved — rollover creates its own audit event |
| Content | Preserved |

---

## Rollover Eligibility Validation

### Source Year Must Be
1. `lifecycle_status = 'current'`
2. Belongs to the requesting institution (RLS + service validation)
3. Not already rolled over (no existing rollover record with this source)

### Destination Year Must Be
1. `lifecycle_status = 'upcoming'`
2. Same institution as source
2. `start_date > source.end_date` (chronologically after source)
3. All required terms exist (at least as many terms as source)
4. Same number of terms or more (sequence compatibility)

### Institution Must Be
1. `status = 'active'` (not suspended/archived)
2. Rollover performed by user with `academics.manage` permission

---

## Term Mapping Strategy

### Sequence-Based Mapping (Authoritative)
```
Source Term (sequence=1) → Destination Term (sequence=1)
Source Term (sequence=2) → Destination Term (sequence=2)
Source Term (sequence=3) → Destination Term (sequence=3)
...
```

### Blocker Conditions
- Destination has fewer terms than source
- Any destination term missing for a source term sequence
- Destination term dates overlap with source term dates

---

## Level Progression Rules

### Within Program
```
Level (sequence=1) → Level (sequence=2)
Level (sequence=2) → Level (sequence=3)
...
Level (sequence=max) → GRADUATION (cohort archived, no destination cohort)
```

### Blocker Conditions
- No level exists at `current_level.sequence + 1` within same program
- Current level is already final (max sequence) → graduation path

---

## Idempotency & Concurrency

### Database-Level
- Unique constraint on `academic_year_rollovers` table: `(source_academic_year_id, destination_academic_year_id)`
- Partial unique index prevents duplicate successful rollovers for same pair

### Application-Level
- Preview computes deterministic plan hash
- Execution revalidates all preconditions
- Transactional execution with row locks on source/destination years
- Second execution returns stable `ROLLOVER_ALREADY_COMPLETED` response

---

## Transactional Boundary

### Single Transaction Scope
```sql
BEGIN;
-- 1. Lock source year (FOR UPDATE)
-- 2. Lock destination year (FOR UPDATE)  
-- 3. Validate source=current, destination=upcoming
-- 4. Validate destination terms exist
-- 5. Validate all cohort progressions have valid next levels
-- 6. Create rollover record (status='running')
-- 7. Progress each cohort:
--    a. If final level → UPDATE cohort SET status='archived'
--    b. Else → INSERT new cohort in destination year with next level
-- 8. Create destination subject offerings for each mapped term/cohort
-- 8. Transition source year: lifecycle_status='closed'
-- 9. Transition destination year: lifecycle_status='current'
-- 10. Update rollover record (status='completed', completed_at=now())
-- 11. Append audit event
COMMIT;
```

### Rollback Conditions
- Any validation failure
- Any DB constraint violation
- Any exception during cohort progression
- Any exception during offering creation
- Lifecycle transition failure

---

## Preview Plan Structure

```typescript
interface RolloverPreview {
  sourceYear: { id, name, lifecycleStatus, startDate, endDate };
  destinationYear: { id, name, lifecycleStatus, startDate, endDate };
  cohorts: CohortProgressionPlan[];
  offerings: OfferingCarryForwardPlan[];
  termMapping: TermMappingPlan[];
  summary: {
    cohortsToProgress: number;
    cohortsToGraduate: number;
    offeringsToCreate: number;
    offeringsToReuse: number;
  };
  warnings: Warning[];
  blockers: Blocker[];
}
```

### Warning vs Blocker
| Type | Examples |
|------|----------|
| **Blocker** | Missing destination terms, missing next level, destination already rolled over, source not current, destination not upcoming, cross-institution |
| **Warning** | Some cohorts graduating (no destination cohort), manual destination offerings exist (will be reused), teacher assignments not carried |

---

## Audit Event

```typescript
{
  action: "academic_year.rollover.completed",
  institutionId: uuid,
  actorId: uuid,
  metadata: {
    sourceAcademicYearId: uuid,
    destinationAcademicYearId: uuid,
    cohortsProgressed: number,
    cohortsGraduated: number,
    offeringsCreated: number,
    offeringsReused: number,
    executedAt: ISO datetime
  }
}
```

---

## Rollover History Record (Persisted)

```typescript
// Table: academic_year_rollovers
{
  id: uuid,
  institutionId: uuid,
  sourceAcademicYearId: uuid,
  destinationAcademicYearId: uuid,
  status: 'completed' | 'failed',
  initiatedByUserId: uuid,
  startedAt: timestamptz,
  completedAt: timestamptz | null,
  summary: { cohortsProgressed, cohortsGraduated, offeringsCreated, offeringsReused },
  error: string | null,
  createdAt: timestamptz
}

// Unique constraint: (sourceAcademicYearId, destinationAcademicYearId)
```

---

## API Contract

### Preview
```
POST /api/v1/academic-years/rollover/preview
Body: { sourceAcademicYearId: uuid, destinationAcademicYearId: uuid }
Response: RolloverPreview
```

### Execute
```
POST /api/v1/academic-years/rollover
Body: { sourceAcademicYearId: uuid, destinationAcademicYearId: uuid, previewHash: string }
Response: RolloverExecutionResult
```

### History
```
GET /api/v1/academic-years/rollover/history
Response: RolloverHistoryRecord[]
```

---

## Error Codes

| Code | HTTP | Scenario |
|------|------|----------|
| `ROLLOVER_INVALID_SOURCE` | 400 | Source not current / not found / wrong institution |
| `ROLLOVER_INVALID_DESTINATION` | 400 | Destination not upcoming / wrong institution / date invalid |
| `ROLLOVER_ALREADY_COMPLETED` | 409 | Same source/destination pair already rolled over |
| `ROLLOVER_CONFLICT` | 409 | Missing terms, missing next level, destination already has rollover |
| `ROLLOVER_DESTINATION_NOT_READY` | 409 | Missing required destination terms |
| `ROLLOVER_PLAN_STALE` | 409 | Preview hash mismatch / plan recomputed differs |
| `ROLLOVER_SOURCE_NOT_CURRENT` | 400 | Source lifecycle_status != 'current' |
| `ROLLOVER_DESTINATION_NOT_UPCOMING` | 400 | Destination lifecycle_status != 'upcoming' |

---

## Web UX Flow

```
1. Admin navigates to /academic/years (AcademicYearsPage)
2. Clicks "Rollover" button on CURRENT year row (only visible for current years)
3. Selects destination UPCOMING year from dropdown
4. Clicks "Preview Rollover" → calls preview API
5. Modal shows preview:
   - Source/Destination year info
   - Cohort progression table (source cohort → destination cohort/level or GRADUATED)
   - Offering plan (to create / to reuse)
   - Term mapping table
   - Blockers (red, execution disabled)
   - Warnings (amber, execution allowed)
6. If no blockers: "Execute Rollover" button enabled
7. Confirmation dialog: "This will create new cohorts/offerings and change year statuses. Historical data is preserved."
8. Execute → calls execute API with preview hash
9. Success: shows execution summary, invalidates caches
10. AcademicYearsPage refreshes: source → CLOSED, destination → CURRENT
```

---

## RLS for Rollover History (If Table Added)

| Table | Classification | Policies |
|-------|----------------|----------|
| `academic_year_rollovers` | DIRECT_TENANT | 4 policies (select/insert/update/delete) using `validated_membership_institution()` |

---

## Migration Decision

**Expected: 1 migration** for `academic_year_rollovers` table (idempotency/history persistence)

---

## Out of Scope for Prompt 2

- Generic Calendar / Holidays (Prompt 3+)
- Timetable carry-forward (Prompt 3+)
- Assignment V2 templates (Phase 5)
- Question Bank (Phase 6)
- Weighted Gradebook (Phase 7)
- Notifications V2 (Phase 8)
- Full Localization (Phase 10)