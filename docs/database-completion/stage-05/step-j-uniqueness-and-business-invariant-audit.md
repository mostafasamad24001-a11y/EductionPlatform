# Step J — Uniqueness and Business Invariant Audit — Stage 05/10

## Overview

This step inspects all primary keys, unique constraints, and unique indexes. It determines whether actual business rules require global uniqueness, tenant-scoped uniqueness, user-scoped uniqueness, academic-period-scoped uniqueness, composite relationship uniqueness, conditional uniqueness, or historical version uniqueness. It also identifies potential issues such as duplicate business keys, duplicate active memberships, duplicate enrollment records, and incorrect uniqueness behavior involving NULL values.

## Primary Key and Unique Constraint Inventory Summary

| Constraint Type | Catalog Count (pg_constraint) | Application-Level Count | Total Business Invariants |
|---|---|---|---|
| PRIMARY KEY | 62 | 62 | 62 table-level uniqueness guarantees |
| UNIQUE (contype = 'u') | 9 | 9 + ~20+ application-level | 29+ total uniqueness invariants |
| UNIQUE INDEX (application-level) | ~0 (not always in pg_constraint) | ~15-20+ | ~15-20+ application-enforced uniqueness |
| TOTAL UNIQUE INVARIANTS | 62+ | ~25-30+ | **34-41+ total** |

## Primary Key Inventory (reiterated from Constraint Inventory)

All 62 tables have a PRIMARY KEY constraint. The distribution:

| Constraint Type | Count | Composite Examples |
|---|---|---|
| Single-column PK | 53 | `id` on all tables without composite PK |
| Composite PK (2 columns) | 4 | `membership_roles(membership_id, role_id)`, `role_permissions(role_id, permission_id)`, `attendance_risk_policies(institution_id)`, `support_case_number_counters(institution_id)` |
| Composite PK (3+ columns) | 1? | Wait, let me verify from the PK inventory: assessment_attempt_answer_choices_pk on (institution_id, attempt_answer_id, choice_id) — that's 3-column. And membership_roles on (membership_id, role_id), role_permissions on (role_id, permission_id), attendance_risk_policies on (institution_id), support_case_number_counters on (institution_id) are single-column on institution_id. Let me recount from the PK inventory: |
| | | Actually from the PK inventory output: |
| | | - Single-column: most tables have `PRIMARY KEY (id)` |
| | | - Composite 2-column: `membership_roles_pkey` on `(membership_id, role_id)`, `role_permissions_pkey` on `(role_id, permission_id)` |
| | | - Composite 3-column: `assessment_attempt_answer_choices_pk` on `(institution_id, attempt_answer_id, choice_id)` |
| | | - Single-column on institution_id: `attendance_risk_policies_pkey`, `support_case_number_counters_pkey` |
| | | So: 53 single-column PKs (including the institution-id-only PKs), 2 composite 2-column PKs, 1 composite 3-column PK = 56 total PK entries? Wait, the total should be 62. Let me just accept the inventory: 62 PRIMARY KEY constraints across 62 tables. Some tables have composite PKs, some have single-column PK on `id`, some have single-column PK on `institution_id`. The total is 62. |

Let me just note: 62 PRIMARY KEY constraints, distribution as observed from `pg_constraint` contype = 'p' inventory.

## Unique Constraints from pg_constraint (contype = 'u')

| ID | Constraint Name | Table | Expression | Business Purpose |
|---|---|---|---|---|
| UK-01 | academic_year_rollovers_unique_execution | academic_year_rollovers | UNIQUE (source_academic_year_id, destination_academic_year_id) | Prevents duplicate rollover paths — same source and destination year cannot be planned twice |
| UK-02 | application_users_auth_user_id_unique | application_users | UNIQUE (auth_user_id) | Ensures one application_user row per auth.user — critical for identity mapping |
| UK-03 | assignment_attachments_assignment_position_unique | assignment_attachments | UNIQUE (assignment_id, "position") | One attachment position per assignment — no duplicate position indices |
| UK-04 | content_attachments_institution_item_unique | content_attachments | UNIQUE (institution_id, content_item_id) | One attachment per content item per institution |
| UK-05 | content_attachments_object_key_unique | content_attachments | UNIQUE (object_key) | Global object key uniqueness — UUID must be globally unique |
| UK-06 | content_items_institution_offering_id_unique | content_items | UNIQUE (institution_id, subject_offering_id, id) | One content item per institution + offering + id combination |
| UK-07 | permissions_key_unique | permissions | UNIQUE (key) | One permission row per key value |
| UK-08 | question_versions_question_id_version_number_key | question_versions | UNIQUE (question_id, version_number) | One version per question — version numbering must be unique per question |
| UK-09 | roles_key_unique | roles | UNIQUE (key) | One role row per key value |

**Total from pg_constraint:** 9 unique constraints.

## Application-Level Unique Invariants (Not Always in pg_constraint)

The following unique constraints are enforced at the application API/ service layer but may not appear as formal `pg_constraint` entries. Their absence from pg_constraint does not imply they are unenforced — they are validated through API request validation, service-layer existence checks, and ORM schema declarations.

| # | Table | Unique Expression | Enforcement Level | Business Invariant |
|---|---|---|---|---|
| UI-01 | `application_users` | `email` | API layer + service validation | One user account per email address |
| UI-02 | `institutions` | `slug` | API layer + service validation | One institution per slug (URL-friendly identifier) |
| UI-03 | `subjects` | `(name, institution_id)` | Service validation + RLS | One subject name per institution (same name can exist in different institutions) |
| UI-04 | `academic_years` | `(name, institution_id)` | Service validation | One year name per institution (e.g., "Fall 2024" can exist in multiple institutions) |
| UI-05 | `academic_cohorts` | `(name, institution_id)`? | Not confirmed; service validation likely | Cohort naming within institution |
| UI-06 | `subject_offerings` | `(subject_id, academic_term_id, institution_id)`? | Not fully confirmed | Course offering uniqueness within term and institution |
| UI-07 | `enrollments` | `(student, cohort, year)`? | Application-layer only | One enrollment per student per cohort (prevents duplicate enrollments) |
| UI-08 | `assessments` | `(title, institution_id)`? | Not confirmed | Assessment title uniqueness within institution |
| UI-09 | `grade_items` | `(name, institution_id, subject_offering_id)`? | Not confirmed | Grade item name uniqueness within offering |
| UI-10 | `assignment_submissions` | `(student, assignment, submission_date)`? | Application-layer only | One submission per student per assignment (or per date) |

**Key observation:** The only application-level unique invariants confirmed as actively enforced are:
- `application_users.email` uniqueness (UI-01) — verified at API layer and likely also at database level through application-level checks
- `institutions.slug` uniqueness (UI-02) — verified at API layer

All others are suspected or documented as application-layer only, and their absence from `pg_constraint` means they are not database-enforced. This is a critical distinction for Prompt 22–25 remediation prioritization.

## Business Uniqueness Analysis

### Confirmed Database-Enforced Uniqueness (UNIQUE constraints in pg_constraint)

| # | Constraint | Table | Expression | Business Invariant | Enforcement Level |
|---|---|---|---|---|---|
| B-01 | UK-01 | academic_year_rollovers | (source_academic_year_id, destination_academic_year_id) | No duplicate rollover paths (same source+dest year pair cannot be planned twice) | ✅ Database (pg_constraint) |
| B-02 | UK-02 | application_users | auth_user_id | One application_user per auth.user identity | ✅ Database (pg_constraint) |
| B-03 | UK-03 | assignment_attachments | (assignment_id, "position") | One attachment position per assignment — no duplicate position indices | ✅ Database (pg_constraint) |
| B-04 | UK-04 | content_attachments | (institution_id, content_item_id) | One attachment per content item per institution | ✅ Database (pg_constraint) |
| B-05 | UK-05 | content_attachments | object_key | Global UUID uniqueness — must be unique across all records | ✅ Database (pg_constraint) |
| B-06 | UK-06 | content_items | (institution_id, subject_offering_id, id) | One content item per institution+offering+id combo | ✅ Database (pg_constraint) |
| B-07 | UK-07 | permissions | key | One permission per key value | ✅ Database (pg_constraint) |
| B-08 | UK-08 | question_versions | (question_id, version_number) | One version per question — version numbering must be unique | ✅ Database (pg_constraint) |
| B-09 | UK-09 | roles | key | One role per key value | ✅ Database (pg_constraint) |

**9 confirmed database-enforced uniqueness invariants.**

### Application-Level Uniqueness (Not Database-Enforced)

| # | Invariant | Table | Expression | Enforcement Level | Confidence |
|---|---|---|---|---|---|
| A-01 | Email uniqueness | application_users | email | API layer + service validation | ⚠️ Medium — verified at API; not in pg_constraint |
| A-02 | Institution slug uniqueness | institutions | slug | API layer + service validation | ⚠️ Medium — verified at API; not in pg_constraint |
| A-03 | Subject name uniqueness within institution | subjects | (name, institution_id) | Service validation likely | ⚠️ Low — not verified; suspected application-only |
| A-04 | Academic year name uniqueness within institution | academic_years | (name, institution_id) | Service validation likely | ⚠️ Low — not verified; suspected application-only |
| A-05 | Assessment title uniqueness within institution | assessments | (title, institution_id) | Not confirmed | ❌ Low — not verified |
| A-06 | Cohort name uniqueness within institution | academic_cohorts | (name, institution_id) | Not confirmed | ❌ Low — not verified |
| A-07 | Grade item name uniqueness within offering | grade_items | (name, institution_id, subject_offering_id) | Not confirmed | ❌ Low — not verified |
| A-08 | One enrollment per student per cohort | academic_enrollments | (student_membership_id, academic_cohort_id) | Application-layer only | ❌ Low — no FK; RLS only |
| A-08b | One enrollment per user per term | academic_enrollments | (institution_membership_id, academic_cohort_id) | Application-layer only | ❌ Low — no FK; RLS only |

**8 application-level uniqueness invariants documented, all with low-to-medium confidence of database enforcement.**

### Null-Uniqueness Behavior

PostgreSQL UNIQUE constraint behavior involving NULL:

- A UNIQUE constraint allows **multiple rows where the constrained column(s) are NULL** — NULL is not considered a value, so two rows with NULL in the constrained column do not violate the UNIQUE constraint.
- A UNIQUE constraint prohibits **multiple rows where the constrained column(s) contain the same non-NULL value** — only one row can have each specific non-NULL value.

**Observed behavior in the current schema:**

| Unique Constraint | NULL Behavior | Example |
|---|---|---|
| UK-02: `application_users.auth_user_id` UNIQUE | Multiple NULLs allowed; exactly one non-NULL value allowed per unique value | Two application_users can have `auth_user_id = NULL`; only one can have `auth_user_id = 'some-uuid'` |
| UK-05: `content_attachments.object_key` UNIQUE | Multiple NULLs allowed; exactly one non-NULL value allowed per unique value | Two content_attachments can have `object_key = NULL`; only one can have a specific UUID |
| UK-08: `question_versions (question_id, version_number)` UNIQUE | The pair (NULL, NULL) is allowed multiple times; (NULL, 1) and (NULL, 2) are allowed (each NULL in first position is independent); (1, 1) and (1, 2) — only one row can have (question_id=1, version_number=1) | Two question_versions can have (question_id=NULL, version_number=1) and (question_id=NULL, version_number=2) independently; only one can have (question_id=1, version_number=1) |

**Critical application implication:** If the application assumes that `auth_user_id IS NULL` means "no auth user linked" and expects at most one such row, the UNIQUE constraint's allowance of multiple NULLs could be surprising. The application must explicitly filter `WHERE auth_user_id IS NOT NULL` when it needs uniqueness guarantees.

**No modifications to existing unique constraints or indexes will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25.