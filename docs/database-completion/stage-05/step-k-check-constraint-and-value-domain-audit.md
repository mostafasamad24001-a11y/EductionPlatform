# Step K — Check Constraint and Value Domain Audit — Stage 05/10

## Overview

This step inspects database-level value validation. It evaluates numeric ranges, nonnegative values, required ordering, date ranges, timestamp relationships, valid status values, enumerated domains, percentage values, academic grade ranges, assessment score ranges, version numbers, quantity fields, mutually exclusive fields, and conditional field requirements. It identifies business invariants currently enforced only through application code and determines whether existing CHECK constraints, column types, or default values provide database-level validation.

## CHECK Constraint Inventory (contype = 'c')

**Total CHECK constraints from `pg_constraint` contype = 'c':** 0

**Conclusion:** No CHECK constraints of type 'c' were observed in the PostgreSQL 18.4 catalog inspection (`pg_constraint`).

**All value domain validation is currently enforced through:**

1. **PostgreSQL column data types** — `integer`, `bigint`, `numeric`, `timestamp`, `date`, `boolean`, `varchar`, `text`, `uuid`
2. **NOT NULL constraints** (contype = 'n') — 863+ documented across all tables
3. **RLS policies** (USING / WITH CHECK expressions) — 225 policies; all PERMISSIVE USING; no RESTRICTIVE USING
4. **Application-layer validation** — API request bodies, service-layer business rules
5. **Worker payload validation** — Step G of Prompt 19 (structural + authorization validation)
6. **Domain-specific function predicates** — `validated_membership_institution()`, `self_application_user_id()`, `owns_membership(uuid)`

## Column Type and Domain Analysis

### Numeric Fields

| Table/Column | PostgreSQL Type | Observed Range | NOT NULL | CHECK Constraint | Validation Level |
|---|---|---|---|---|---|
| `assessment_attempts.attempt_number` | integer | 1+ (positive) | ✅ NOT NULL | ❌ No CHECK | Application-layer (positive number guard) |
| `grade_items.max_points` | numeric/decimal | 0+ (nonnegative) | ✅ NOT NULL | ❌ No CHECK | Application-layer (nonnegative guard) |
| `support_case_number_counters.last_number` | integer | 0+ (monotonically increasing) | ✅ NOT NULL | ❌ No CHECK | Application-layer + sequence logic |
| `permissions.key` | varchar/key type | Business-specific alphanumeric | ✅ NOT NULL | ❌ No CHECK | Application-layer |
| `roles.key` | varchar/key type | Business-specific alphanumeric | ✅ NOT NULL | ❌ No CHECK | Application-layer + UK-09 uniqueness |
| `numeric fields in assessments` | integer/numeric | Business-specific (max_attempts, shuffle) | ✅ NOT NULL | ❌ No CHECK | Application-layer |
| `numeric fields in academic_years` | integer | start_year, end_year | ✅ NOT NULL | ❌ No CHECK | Application-layer + business rule |

**Key finding:** No numeric CHECK constraints observed. Numeric range validation (nonnegative, positive) is enforced at the application layer. The PostgreSQL column types (`integer`, `numeric`) provide type-level guarantees (no strings stored in numeric columns) but not value-range guarantees.

### Date and Timestamp Fields

| Table/Column | PostgreSQL Type | Observed Behavior | NOT NULL | CHECK Constraint | Validation Level |
|---|---|---|---|---|---|
| `assessments.start_date` / `end_date` | date | Business academic period | ✅ NOT NULL | ❌ No CHECK | Application-period guard |
| `academic_terms.start_date` / `end_date` | date | Academic term period | ✅ NOT NULL | ❌ No CHECK | Application-period guard |
| `academic_years.start_date` / `end_date` | date | Calendar year span | ✅ NOT NULL | ❌ No CHECK | Application-period guard |
| `holidays.start_date` / `end_date` | date | Holiday period | ✅ NOT NULL | ❌ No CHECK | Application-period guard |
| `scheduled_sessions.date` | date | Session date | ✅ NOT NULL | ❌ No CHECK | Application-date guard |
| `scheduled_sessions.start_time` / `end_time` | time | Session time window | ✅ NOT NULL | ❌ No CHECK | Application-time guard |
| `calendar_events.temporal_mode` | varchar | 'absolute' | ✅ NOT NULL | ❌ No CHECK | Application-mode guard |
| `grade_entries.created_at` / `updated_at` | timestamp | Audit trail | ✅ NOT NULL | ❌ No CHECK | Application-audit guard |
| `audit_logs.created_at` | timestamp | Audit trail | ✅ NOT NULL | ❌ No CHECK | Application-audit guard |

**Key finding:** No date/CHECK constraints observed. Date range validation (no end before start, no historical dates in future) is enforced at the application layer. PostgreSQL `date` and `timestamp` types provide type-level guarantees (no invalid date formats) but not semantic range guarantees.

### Status and Enumerated Fields

| Table/Column | PostgreSQL Type | Observed Values | NOT NULL | CHECK Constraint | Validation Level |
|---|---|---|---|---|---|
| `academic_years.lifecycle_status` | varchar | 'active', 'archived', 'graduated', etc. | ✅ NOT NULL | ❌ No CHECK | Application-status guard; RLS may enforce |
| `academic_terms.status` | varchar | 'active', 'upcoming', 'closed' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `academic_levels.status` | varchar | 'active', 'inactive' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `institutions.status` | varchar | 'active', 'archived', 'pending' | ✅ NOT NULL | ❌ No CHECK | Application-status guard; RLS zero-policy for platform_admins |
| `announcements.status` / `visibility` | varchar | 'draft', 'published', 'archived'; 'visible', 'hidden' | ✅ NOT NULL | ❌ No CHECK | Application-status guard + RLS |
| `assignments.status` | varchar | 'draft', 'published', 'archived' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `assessments.status` | varchar | 'draft', 'published', 'archived' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `assessment_attempts.status` | varchar | 'in_progress', 'completed', 'cancelled' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `grade_entries.status` / `grade_items.status` | varchar | 'posted', 'unposted', 'released' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `content_items.status` | varchar | 'draft', 'published', 'archived' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `notification_recipients.state` | varchar | 'pending', 'sent', 'failed' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `support_cases.status` | varchar | 'open', 'in progress', 'resolved', 'closed' | ✅ NOT NULL | ❌ No CHECK | Application-status guard |
| `memberships.status` | varchar | 'active', 'invited', 'suspended', 'archived' | ✅ NOT NULL | ❌ No CHECK | Application-status guard + RLS membership authorization |

**Key finding:** No CHECK constraints on enumerated fields. Status value validation is enforced at the application layer. However, the `memberships.status` field has RLS-mediated authorization: the `validated_membership_institution()` RLS policy on `institution_memberships` ensures that only memberships with `status = 'active'` (or authorized statuses) are visible to the current user. The RLS predicate effectively constrains the visible status values without a database CHECK.

### Percentage and Score Fields

| Table/Column | PostgreSQL Type | Observed Range | NOT NULL | CHECK Constraint | Validation Level |
|---|---|---|---|---|---|
| `assessment_questions.points` | numeric/decimal | > 0 (positive points) | ✅ NOT NULL | ❌ No CHECK | Application-layer (positive point guard) |
| `grade_items.max_points` | numeric/decimal | > 0 (positive) | ✅ NOT NULL | ❌ No CHECK | Application-layer (positive point guard) |
| `grade_entries.grade` / final score | numeric/decimal or varchar letter grade | Depends on grading system | ✅ NOT NULL | ❌ No CHECK | Application-layer or RLS |
| `assessment_attempts.attempt_score` | numeric/decimal | 0 to max_points | ✅ NOT NULL | ❌ No CHECK | Application-layer or RLS |

**Key finding:** No CHECK constraints for grade ranges (0 to 100, pass/fail, letter grades). Grade domain validation is entirely application-layer or RLS-dependent. The RLS policy `validated_membership_institution()` on `grade_entries` ensures tenant scoping but does not enforce grade value ranges.

### Version and Quantity Fields

| Table/Column | PostgreSQL Type | Observed Behavior | NOT NULL | CHECK Constraint | Validation Level |
|---|---|---|---|---|---|
| `question_versions.version_number` | integer | 1, 2, 3, ... (increasing) | ✅ NOT NULL | ✅ Part of UK-08 UNIQUE (question_id, version_number) | Uniqueness via UNIQUE constraint; range not CHECKED |
| `support_case_number_counters.last_number` | integer | Monotonically increasing | ✅ NOT NULL | ❌ No CHECK | Application-layer sequence guard; gaps possible |
| `content_items.version` (if present) | integer | Version tracking | May not exist | — | — |
| `academic_years.sequence` | integer | Term sequence number | ✅ NOT NULL | ❌ No CHECK | Application-layer |

**Key finding:** `question_versions.version_number` has a UNIQUE constraint (UK-08) ensuring one version per question, but no CHECK constraint ensuring version numbers are positive or sequential. The application must enforce sequential versioning logic.

### Mutually Exclusive Fields

No observed mutually exclusive field patterns where `CHECK (field_a IS NULL OR field_b IS NULL)` or similar patterns exist. All fields appear to be independently nullable or NOT NULL without mutual exclusion logic at the database level. Application-layer validation handles any mutual exclusivity requirements (e.g., "either source_assessment_id OR source_attempt_id may be set, but not both" — this is grade_items source assessment logic).

### Conditional Field Requirements

No observed CHECK constraints of the form `CHECK (condition_a IS TRUE => field_b IS NOT NULL)` or similar conditional requirements. Conditional field validity is enforced at the application layer. For example:

- When `grade_items.source_type = 'assessment'`, `source_assessment_id` should be set
- When `grade_items.source_type = 'exam'`, `source_exam_id` should be set
- These are enforced through service-layer validation and RLS predicates, not database CHECK constraints.

## Identified Value-Domain Gaps (Pre-Remediation)

| # | Domain | Table/Column | Expected Invariant | Current Enforcement | Gap Severity |
|---|---|---|---|---|---|
| GD-01 | Numeric range (nonnegative) | `grade_items.max_points` | `max_points >= 0` | Application-layer only | MEDIUM |
| GD-02 | Numeric range (positive) | `assessment_attempts.attempt_number` | `attempt_number >= 1` | Application-layer only | MEDIUM |
| GD-03 | Date range (end after start) | `academic_terms.end_date` after `start_date` | `end_date > start_date` | Application-layer only | MEDIUM |
| GD-04 | Date range (session within term) | `scheduled_sessions.date` within academic term | Term-bound date guard | Application-layer only | MEDIUM |
| GD-05 | Score range (0 to max_points) | `grade_entries.grade` or score | `0 <= score <= max_points` | Application-layer only; RLS provides tenant scoping only | MEDIUM |
| GD-06 | Version monotonicity | `question_versions.version_number` | `version_number > previous` | UNIQUE constraint (UK-08) only; no sequential CHECK | LOW |
| GD-05b | Grade letter range | `grade_entries.grade` letter grade | A-F or pass/fail depending on system | Application-layer only | LOW |
| GD-07 | Permission key format | `permissions.key` | Business-specific format | Application-layer only | LOW |
| GD-08 | Role key format | `roles.key` | Business-specific format | Application-layer only + UK-09 uniqueness | LOW |
| GD-09 | Status value from enumerated set | All `*_status` columns | Value from approved set | Application-layer + RLS mediation | LOW |
| GD-10 | Assessment score within bounds | `assessment_attempts.attempt_score` | `0 <= score <= assessment.max_points` | Application-layer only | MEDIUM |

**10 identified value-domain gaps.** All are currently enforced at the application layer. No database-level CHECK constraints exist to provide these guarantees.

**Gap severity classification:**
- **MEDIUM:** GD-01 through GD-05, GD-10 — gaps that could lead to invalid data states (negative scores, backwards dates, out-of-range grades) if application validation is bypassed or malfunctioning.
- **LOW:** GD-06 through GD-09 — gaps that affect data consistency or format but have limited consequence (version ordering, key formats, status values). Still important for data quality but not safety-critical.

**No CHECK constraints will be introduced during Prompt 21.** All gaps are documented for remediation assignment in Prompts 22–25 (Prompt 24 specifically addresses CHECK constraint addition as part of lifecycle and constraint hardening).

**No modifications to existing column types, defaults, or constraint definitions will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25.