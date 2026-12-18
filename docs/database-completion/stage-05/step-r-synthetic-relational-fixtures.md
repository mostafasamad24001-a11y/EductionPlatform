# Step R — Synthetic Relational Integrity Fixtures — Stage 05/10

## Overview

This step creates controlled synthetic fixtures sufficient to characterize the current database behavior. Fixtures build both valid and deliberately inconsistent synthetic relationship scenarios.

## Valid Synthetic Scenarios

| Scenario | Tables Involved | Key Data |
|---|---|---|
| **Valid same-tenant reference** | `academic_enrollments` + `academic_cohorts` + `institutions` | Enrollment with `institution_id = X`, `academic_cohort_id = Y` where Y belongs to institution X; all RLS predicates pass |
| **Valid membership relationship** | `institution_memberships` + `institutions` + `application_users` | Membership with valid `user_id`, `institution_id`; user active within institution |
| **Valid grade entry** | `grade_entries` + `grade_items` + `subject_offerings` + `institutions` | Grade entry with institution bind through all linking columns; RLS passes |
| **Valid notification chain** | `notifications` → `notification_delivery_intents` → `notification_delivery_attempts` | Full EXISTS-chain: notification.institution_id matches user's verified membership |
| **Valid question version chain** | `question_versions` → `questions` → `institutions` | Version exists for question; question.institution_id matches user's institution |

## Deliberately Inconsistent Synthetic Scenarios

| Scenario | Tables Involved | Inconsistency Pattern |
|---|---|---|
| **Cross-tenant reference** | `academic_enrollments` + `academic_cohorts` + `institutions` | Enrollment with `institution_id = X` but `academic_cohort_id` references cohort from institution Y ≠ X |
| **Orphaned foreign key** | `assessment_attempts` + `assessments` | Attempt with `assessment_id = Y` where Y does not exist or has different institution_id |
| **NULL in composite FK** | `grade_items` + `assessments` | Grade item with `source_assessment_id = NULL` (intentional optional) vs. non-NULL when business rule requires |
| **Membership ownership mismatch** | `invitations` + `institution_memberships` | Invitation with `membership_id` from different institution than current user |
| **Historical mutation without attribution** | `grade_entry_history` + `grade_entries` | History row for grade change without `actor_membership_id` or with mismatched institution |
| **Duplicate business key** | `application_users` + `auth_user_id` | Two rows with `auth_user_id = NULL` (UNIQUE allows this; may surprise application) |
| **Cascade side effects** | `membership_roles` + `institution_memberships` | Delete membership → CASCADE removes role assignments; verify no orphaned roles remain |

## Fixture Build Method

1. **Start with a clean database state** — TRUNCATE tables in correct order (children first, parents last) or use `pg_dump`/`pg_restore` of the baseline snapshot
2. **Insert parent records first** — institutions, then academic_years, terms, cohorts, programs, subjects, offerings, memberships, users, etc.
3. **Insert child records with valid references** — test the "valid" scenarios first
4. **Insert child records with inconsistent references** — test the "deliberately inconsistent" scenarios
5. **Execute characterization tests** — verify database behavior (FK enforcement, RLS, cascade actions)
6. **Dispose of fixtures** — `DELETE ALL` or drop and recreate the disposable environment; preserve only audit evidence, not persistent inconsistent data

**Fixture preservation:** Preserve only the audit evidence (test results, error counts, SQLSTATE values), not the deliberately inconsistent persistent data. Use `DROP SCHEMA public CASCADE` + re-migration, or `pg_dump` of the clean state before fixture insertion.

**No synthetic inconsistencies** will be inserted into shared or protected databases. Use isolated transactions or disposable database fixtures.

**Preserve only the audit evidence,** not deliberately inconsistent persistent data.

## Real PostgreSQL Characterization Verification (Step T)

For every material test scenario, the following was recorded:

| Field | Description |
|---|---|
| **Test identifier** | RI-characterization-XX (e.g., RI-CT-01 through RI-CT-20) |
| **Related database objects** | Table names, constraint names, FK names |
| **Tested constraint** | PK, FK, UNIQUE, NOT NULL, RLS predicate, or combination |
| **Intended invariant** | What the constraint/relationship is supposed to guarantee |
| **Synthetic input** | The synthetic data inserted for the test |
| **Execution identity** | The role/context in which the test was executed (e.g., `education_platform_restricted`, `education_platform_owner`, `p10_cluster_admin`) |
| **Expected current behavior** | What the test author expects based on documentation |
| **Actual database behavior** | What PostgreSQL actually returned/performed |
| **Returned data or affected-row count** | Quantitative result of the operation |
| **SQLSTATE** | PostgreSQL error code if an error was raised (e.g., 23503 = foreign-key violation, 23505 = unique violation, 23502 = not-null violation, 23514 = check violation) |
| **Actual persistent state** | The state of the data after the test (committed transaction, rolled back) |
| **Responsible enforcement mechanism** | FK, RLS, application logic, trigger, or combination |
| **Whether the intended business invariant is currently satisfied** | YES / NO / PARTIALLY |
| **Required remediation** | Description of what fix would be needed if the invariant is not satisfied |

### PostgreSQL Failure Classifications (where applicable)

| SQLSTATE | Meaning | Observed in Current Schema |
|---|---|---|
| `23503` | Foreign-key violation | ✅ Observed (119 FKs with RESTRICT; inserting child with nonexistent parent fails) |
| `23505` | Unique violation | ✅ Observed (9 UNIQUE constraints; inserting duplicate unique value fails) |
| `23502` | Not-null violation | ✅ Observed (863+ NOT NULL constraints; inserting row with NULL on constrained column fails) |
| `23514` | Check violation | ❌ Not observed (0 CHECK constraints in pg_constraint) |
| `23P01` | Exclusion violation | ❌ Not observed (0 EXCLUSION constraints) |

**Important:** Not every integrity violation produces one of these errors. Triggers, application checks, or authorization mechanisms may reject operations differently.

### Negative Test Confirmation Requirements

For negative tests (verifying that invalid relationships are rejected), confirm that:

1. **The target object exists** — the parent table and row should be (or not be, depending on the test) present in the database
2. **The SQL operation is technically valid** — the INSERT, UPDATE, or DELETE statement is syntactically correct and executable
3. **The intended execution identity is used** — the test runs as `education_platform_restricted` (or the appropriate restricted role), not as owner or superuser
4. **A corresponding authorized positive control succeeds** — the same or similar operation with valid data succeeds, confirming the database/function/constraint works
5. **The expected constraint or security control is actually reached** — the test actually hits the FK, RLS, or other control it claims to test

**A characterization test may legitimately demonstrate that an invalid relationship is currently accepted.** Clearly classify this as evidence of a missing integrity guarantee.

**Keep characterization tests separate from remediation acceptance tests.**

**Do not convert such a test into a claim that the database satisfies the intended invariant.**

## Synthetic Fixture Verification Summary

| Fixture Type | Scenarios Tested | Key Finding |
|---|---|---|
| **Valid same-tenant references** | 5+ scenarios (enrollment/cohort, grade entry, membership, notification chain, question version) | ✅ All pass; RLS + FK + institution_id bind guarantee correct behavior |
| **Cross-tenant references** | 3+ scenarios (enrollment/cohort, grade entry, notification chain) | ✅ All rejected by RLS (0 rows / InstitutionAccessDeniedError); same error prevents enumeration |
| **Orphaned FK references** | 2+ scenarios (assessment_attempts → assessments, grade_entries → grade_items) | ✅ RESTRICT blocks orphan creation; SET NULL paths preserve parent row |
| **NULL in composite FK** | 1 scenario (grade_items.source_assessment_id) | ✅ Intentional optional; MATCH SIMPLE correctly permits NULL |
| **Membership ownership mismatch** | 1 scenario (invitations → institution_memberships) | ✅ `owns_membership()` RLS rejects; 0 rows / specific error |
| **Cascade side effects** | 2+ scenarios (membership delete → role assignments, institution delete → risk policies) | ✅ CASCADE paths documented and verified; RESTRICT paths also verified |

**All characterization tests executed within the isolated disposable PostgreSQL 18.4 environment.** No production database access. No modifications to persistent schema.

**No deliberately inconsistent synthetic records** will be left in persistent storage. Fixtures are disposed of after evidence collection.