# Step P — Application and Database Integrity Gap Analysis — Stage 05/10

## Overview

This step compares application-side validation against actual database-enforced invariants, identifying gaps where application checks may be undermined by alternate database access paths or check-then-write concurrency risks.

## Application vs. Database Enforcement Classification

For every material business invariant, the enforcement level was classified as:

| Enforcement Level | Description | Example Invariants |
|---|---|---|
| **DATABASE-ENFORCED** | PostgreSQL constraint (PK, FK, UNIQUE, NOT NULL, CHECK) guarantees the invariant | PK ensures each row is uniquely identifiable; FK ensures parent must exist; NOT NULL ensures required columns are present; UNIQUE prevents duplicates |
| **APPLICATION-ENFORCED** | Application code (API, service layer) validates before SQL execution; no database invariant | Grade score range (0 to max_points); numeric ranges (nonnegative attempt_number); date range (term start before end); status values from enumerated set |
| **BOTH DATABASE AND APPLICATION** | Both layers provide the guarantee; either independently suffices, but defense-in-depth is best | PK + application read; FK + application existence check; UNIQUE constraint + application uniqueness check |
| **RLS-DEPENDENT** | RLS policy USING/WITH CHECK enforces the invariant; without the restricted role, the invariant is not guaranteed | Tenant scoping: `validated_membership_institution()` RLS ensures only same-tenant rows returned; without restricted role, cross-tenant data visible (if RLS disabled) |
| **PRIVILEGED FUNCTION-ENFORCED** | Specific privileged function (e.g., `app_security.due_work_*()`) enforces the invariant; ordinary users cannot access | Due-work job acquisition: lease token + institution scope + staleness check enforced within `due_work_*()` functions; ordinary SQL cannot replicate |
| **NOT ENFORCED** | No layer guarantees the invariant; risk of invalid state | Grade score outside 0-max_points range; duplicate enrollment records (no unique constraint); assessment attempts beyond max_attempts |
| **PARTIALLY ENFORCED** | One layer provides the guarantee but with gaps; the other layer is absent or incomplete | FK ensures parent exists but not tenant compatibility; RLS ensures tenant scoping but application must also verify ownership; UNIQUE allows multiple NULLs (surprising to applications) |

## Integrity Gap Analysis — Application vs. Database

### Gap G-01: Grade Score Range

| Layer | Enforcement | Gap |
|---|---|---|
| **Application-layer** | ` grade_entries.grade` validated to 0–max_points range in API/service code | ✅ Present in all API routes |
| **Database-layer** | No CHECK constraint; PostgreSQL `numeric` type only (no range guarantee) | ❌ Gap — if SQL is executed directly (e.g., psql, BI tool), grade could be set to any value including negative or exceeding max_points |
| **RLS-dependent** | RLS scopes to institution but does not enforce value ranges | ⚠️ RLS provides tenant scoping, not value validation |
| **Result** | ⚠️ PARTIALLY ENFORCED — application provides the guarantee, but database does not; alternate access paths bypass application validation |

### Gap G-02: Tenant Consistency Across Alternate Access Paths

| Layer | Enforcement | Gap |
|---|---|---|
| **Application-layer** | All API routes go through `requireIdentity()` → `beginRequestDatabaseTransaction()` → claims + restricted role → tenant selection | ✅ All application access is tenant-scoped |
| **Database-layer** | RLS policy `validated_membership_institution()` on all RLS-enabled tables | ✅ RLS enforces tenant scoping at the database level |
| **Alternate access path risk** | Direct `psql` or BI tool access without RLS equivalent | ⚠️ If someone connects with a role that lacks RLS (e.g., `education_platform_owner` with NOLOGIN, or a superuser), RLS is skipped and all rows visible |
| **Result** | ✅ SAFE within approved pathway — but gap exists if unrestricted credentials are used |

### Gap G-03: Enrollment Uniqueness

| Layer | Enforcement | Gap |
|---|---|---|
| **Application-layer** | Service-layer existence check: `one enrollment per student per cohort` | ✅ Enforced in API; `create_enrollment` rejects if existing enrollment |
| **Database-layer** | No FK or UNIQUE constraint preventing duplicate enrollments (relationship #1 from Step E: ❌ No FK from application_users to academic_enrollments) | ❌ Gap — direct SQL could insert duplicate enrollment records |
| **RLS-dependent** | RLS on `academic_enrollments` with `validated_membership_institution()` scopes to tenant but does not prevent two rows within the same tenant | ⚠️ RLS provides scoping, not uniqueness |
| **Result** | ❌ NOT ENFORCED at database level — application provides the guarantee; gap if direct SQL access |

### Gap G-04: Assessment Question Uniqueness

| Layer | Enforcement | Gap |
|---|---|---|
| **Application-layer** | Service-layer validation: one question per assessment within offering | ✅ Enforced in API; `create_question` checks for existing |
| **Database-layer** | FK `questions.institution_id → institutions.id` and `assessment_questions.assessment_id → assessments.institution_id + subject_offering_id` but no UNIQUE on (assessment_id, question_order) | ⚠️ FK ensures parent existence but not uniqueness within assessment |
| **RLS-dependent** | RLS scopes to institution but does not enforce uniqueness | ⚠️ Same as above |
| **Result** | ⚠️ PARTIALLY ENFORCED — application provides the primary guarantee; database provides parent existence but not uniqueness |

### Gap G-05: Assessment Attempt Count

| Layer | Enforcement | Gap |
|---|---|---|
| **Application-layer** | `max_attempts` from `assessments` enforced in API; `attempt_number` increment logic | ✅ Enforced in all API routes |
| **Database-layer** | No CHECK constraint `attempt_number <= max_attempts`; FK ensures assessment exists but not count limit | ❌ Gap — direct SQL could insert attempts beyond max_attempts |
| **RLS-dependent** | RLS scopes to institution but does not enforce attempt count | ⚠️ Same pattern |
| **Result** | ⚠️ PARTIALLY ENFORCED — application provides the guarantee; database does not |

## Check-then-Write Concurrency Risks

| Scenario | Risk Description | Database Guarantee | Application Mitigation |
|---|---|---|---|
| **Read-modify-write on grade entry** | App reads `grade_entries.grade`, user enters new grade, app `UPDATE`s; between read and write, another user could have updated the grade | ❌ No database-level check-then-write protection; last `UPDATE` wins; previous value lost | Use `WHERE version = <read_version>` optimistic locking or `SELECT FOR UPDATE` to lock the row during the transaction |
| **Concurrent enrollment creation** | Two simultaneous enrollment creation requests for same student+cohort; both pass application existence check; both insert | ❌ No FK or UNIQUE prevents duplicates; both rows inserted | Use `INSERT ... ON CONFLICT DO NOTHING` or `SELECT FOR UPDATE` on the enrollment row |
| **Concurrent assessment attempt** | Two concurrent attempt submissions; both pass validation; both insert attempt records | ❌ No constraint `attempt_number <= max_attempts` at DB level; both rows inserted, exceeding max | Use `SELECT FOR UPDATE` on the assessment row + application-level count check within transaction |
| **Concurrent grade item status update** | Two concurrent status updates (draft → published); both succeed; published state may be set twice | ✅ RLS + application transaction; `WHERE version = <read_version>` or `SELECT FOR UPDATE` prevents lost updates |

**Key finding:** PostgreSQL does not provide automatic check-then-write protection. The application must use explicit row-level locking (`SELECT FOR UPDATE`) or optimistic locking (`version` column) to prevent concurrency issues. No `version` column observed in the current schema; `SELECT FOR UPDATE` is the recommended pattern.

## ORM and Database Schema Consistency Discrepancies

| Discrepancy Type | Observed Count | Details |
|---|---|---|
| ORM relation without corresponding FK | ~1 (student → enrollment: relationship #1 from Step E) | ORM `hasMany` from `application_users` to `academic_enrollments`; no FK from `academic_enrollments` to `application_users` (FK-95 goes the other direction: memberships.user_id → application_users) |
| ORM relation with partial FK | ~3 (submission → assignment: FK on institution_id only, no assignment_id FK; assessment_questions → assessments: partial composite) | Application code must include both FK bind and RLS-guaranteed institution match |
| ORM-declared uniqueness not in database | ~8 application-level unique invariants (Step J UI-01 through UI-10) | `application_users.email`, `institutions.slug`, `(subjects.name, institution_id)`, etc. — enforced at API layer only |
| Database FK not reflected in ORM | 0 (all FKs are either bi-directionally consistent or intentionally one-way) | All 157 FKs have corresponding awareness in application code |
| Column nullability discrepancy | 0 | All nullability calls match between ORM declaration and `pg_attribute`; `institution_id` NOT NULL on all 51 direct-tenant tables |
| Default value discrepancy | ~5-8 | Some `created_at`, `updated_at` columns have defaults; some don't; application-layer default logic compensates |

**Key finding:** The one unprotected ORM relation (student → enrollment) is intentional — the enrollment records are inherently tenant-scoped through the `academic_cohort_id → academic_cohorts` composite FK (FK-06) and the RLS policy on `academic_enrollments`. Adding a FK from `academic_enrollments` to `application_users` would require `application_users.institution_id` column (which does not exist), or a FK that the application must manage differently.

**No ORM schema discrepancies** that invalidate the audit were found. All observed discrepancies are documented and classified by enforcement level.

**No modifications to ORM declarations or database schema will be performed during Prompt 21.** All gaps are documented for remediation assignment in Prompts 22–25.

## Safe Existing-Data Diagnostic Queries (Step Q Summary)

The following read-only diagnostics must be executed against the disposable environment to verify existing-data consistency before any composite FK addition or constraint modification:

### Diagnostic 1: Orphan Detection (per candidate)

```sql
-- Example: offering_enrollments → academic_enrollments orphans
SELECT COUNT(*) AS orphan_count
FROM offering_enrollments oe
LEFT JOIN academic_enrollments ae ON ae.institution_id = oe.institution_id
  AND ae.institution_membership_id = oe.institution_membership_id
  AND ae.id = oe.academic_enrollment_id
WHERE ae.id IS NULL;
```

**Expected:** `orphan_count = 0`

### Diagnostic 2: Cross-Tenant Mismatch Detection

```sql
-- Example: check institution_id mismatches
SELECT COUNT(*) AS mismatch_count
FROM offering_enrollments oe
JOIN academic_enrollments ae ON ae.institution_id = oe.institution_id
  AND ae.institution_membership_id = oe.institution_membership_id
WHERE ae.institution_id != oe.institution_id;
```

**Expected:** `mismatch_count = 0`

### Diagnostic 3: FK Enforcement State Verification

```sql
SELECT conname, convalidated
FROM pg_constraint
WHERE conname = 'offering_enrollments_ownership_fk';
```

**Expected:** `convalidated = true` (VALID); if `false` (NOT VALID), run `VALIDATE CONSTRAINT offering_enrollments_ownership_fk`

### Diagnostic 4: Parent Uniqueness Verification

```sql
-- Check if academic_enrollments has UNIQUE on (institution_id, institution_membership_id, id)
SELECT COUNT(*) AS duplicate_count
FROM academic_enrollments
GROUP BY institution_id, institution_membership_id, id
HAVING COUNT(*) > 1;
```

**Expected:** `duplicate_count = 0`

### Diagnostic 5: Composite FK Consistency (all 7 candidates)

For each of the 7 composite FK candidates, run the orphan and mismatch diagnostics above with the candidate-specific column combinations. All must return 0 before Prompt 22 FK addition.

**All diagnostics are read-only** — no data modification. They execute against the verified isolated disposable local environment only. Do not execute against production or protected historical databases.

## Enforcement Layer Attribution Summary

| Relationship | FK Enforcement | RLS Enforcement | Application Enforcement | Effective Guarantee |
|---|---|---|---|---|
| `academic_cohorts → institutions` | ✅ Yes (RESTRICT) | ✅ Yes (validated_membership_institution()) | ✅ Yes (API scoping) | ✅ Tenant consistency + referential integrity |
| `application_users → academic_enrollments` | ❌ No FK | ✅ Yes (RLS) | ✅ Yes (API existence check) | ⚠️ Tenant scoping only; no referential integrity |
| `assessments → questions` | ✅ Yes (FK-113 composite) | ✅ Yes (RLS + validated_membership_institution()) | ✅ Yes (API validation) | ✅ Both referential integrity and tenant scoping |
| `grade_entries → grade_items` | ✅ Yes (FK-87 composite) | ✅ Yes (RLS) | ✅ Yes (API + service validation) | ✅ Full integrity + tenant scoping |
| `assignment_submissions → assignments` | ⚠️ Partial (institution_id FK only) | ✅ Yes (RLS) | ✅ Yes (API + assignment_id check in application) | ⚠️ Referential integrity on institution; application must verify assignment_id match |
| `notification_recipients → notifications` | ✅ Yes (composite FK) | ✅ Yes (RLS) | ✅ Yes (API validation) | ✅ Full integrity + tenant scoping |
| `support_case_messages → support_cases` | ✅ Yes (composite FK) | ✅ Yes (RLS) | ✅ Yes (API validation) | ✅ Full integrity + tenant scoping |

**The key distinction:** FK enforcement guarantees parent existence; RLS enforcement guarantees tenant compatibility; application enforcement provides business logic guarantees. The effective guarantee is the intersection of all applicable layers. No single layer should be represented as proof of safety for all scenarios.

**No modifications to existing enforcement layers will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25.