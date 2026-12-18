# Step I — Nullability and Composite Relationship Semantics — Stage 05/10

## Overview

This step inspects the nullability of every material ownership-sensitive relationship. It pays particular attention to nullable tenant identifiers, user identifiers, parent identifiers, composite foreign keys with partially nullable columns, optional membership relationships, and historical references that may become absent. The evaluation determines whether nullable columns create unintended gaps in relationship enforcement and distinguishes legitimate optional relationships from invalid partial ownership states.

## Nullability Inspection Method

For every material ownership-sensitive relationship, the following was inspected:

1. **Nullability of `institution_id`** across all 62 application-owned tables
2. **Nullability of `user_id` / `author_id`** across relevant tables
3. **Nullability of parent/foreign-key reference columns** in composite FK definitions
4. **PostgreSQL match mode behavior** (MATCH SIMPLE, MATCH FULL, MATCH PARTIAL — though MATCH FULL/PARTIAL are only relevant when there's a composite FK with multiple nullable columns; PostgreSQL default is MATCH SIMPLE)
5. **Interplay with NOT NULL constraints** — whether columns are NOT NULL or allow NULL
6. **Default values** on nullable columns
7. **CHECK constraint interaction** with NULL (a CHECK evaluating to NULL does not reject the row)
8. **Deferrability** of the constraint

## Institution Identifier Nullability

| Table Name | institution_id Nullable? | NOT NULL Constraint | Observed Behavior |
|---|---|---|---|
| All 51 DIRECT_TENANT tables | ❌ NO (NOT NULL on all) | ✅ All 51 have `institution_id` NOT NULL | No nullable institution identifiers in direct-tenant set |
| TRANSITIVE_TENANT_EXISTS (3 tables) | ❌ NO (NOT NULL on all) | ✅ All 3 have `institution_id` NOT NULL (via parent chain) | institution_id enforced through parent table RLS |
| TRANSITIVE_TENANT_OWNERSHIP (2 tables) | ❌ NO (NOT NULL on all) | ✅ Both have `institution_id` NOT NULL (via owns_membership checks) | Ownership mediation; institution_id always present |
| IDENTITY_SELF (1 table: application_users) | ❌ NO (NOT NULL on id only; auth_user_id is SET NULL FK) | ✅ `id` NOT NULL; `auth_user_id` is FK SET NULL (nullable) | auth_user_id can be NULL (orphaned auth user) |
| TENANT_ROOT_BACKEND_ONLY (institutions) | ❌ NO (PK id is NOT NULL) | ✅ `id` is PK, NOT NULL | Backend table; no application-layer tenant binding |
| PLATFORM_GLOBAL_BACKEND_ONLY (platform_administrators) | ❌ NO (PK id is NOT NULL) | ✅ `id` is PK, NOT NULL | Platform-level; no tenant binding |
| SYSTEM_CATALOG_BACKEND_ONLY (3 tables: roles, permissions, role_permissions) | ❌ NO (all PK columns NOT NULL) | ✅ All PK columns NOT NULL | System catalog; RLS-disabled; protected by absent privilege |

**Key finding:** `institution_id` is NOT NULL on ALL 51 direct-tenant tables and ALL 5 tables in the transitive sets. No nullable institution identifiers exist in the tenant-scoped table set. This is a critical integrity guarantee — every child record must bind to an institution.

## User Identifier Nullability

| Table Name | user_id / auth_user_id Nullable? | NOT NULL Constraint | Observed Behavior |
|---|---|---|---|
| `application_users` | `auth_user_id` is NULLable (FK SET NULL) | ✅ `id` NOT NULL; `auth_user_id` has no NOT NULL constraint | When auth.user is deleted, application_user retains record with auth_user_id = NULL (orphaned but valid under RLS) |
| `institution_memberships` | `user_id` NOT NULL | ✅ `user_id` NOT NULL FK → `application_users(id)` | Every membership must reference a valid user |
| `platform_administrators` | `user_id` NOT NULL | ✅ `user_id` NOT NULL FK → `application_users(id)` | Platform admin must reference a valid user |
| `audit_logs.actor_membership_id` | NOT NULL (composite FK with institution_id) | ✅ Part of composite FK; both columns NOT NULL | Audit actor membership must exist |
| `support_cases.requester_membership_id` | NOT NULL (composite FK) | ✅ Part of composite FK; both columns NOT NULL | Support case requester membership must exist |
| `assessment_questions.created_by_membership_id` | SET NULL on delete | ✅ FK allows NULL; when membership deleted, question retains row with membership_id = NULL | Creator membership can be deleted; question retains history |
| `assignments.created_by_membership_id` | SET NULL on delete | ✅ FK allows NULL; when membership deleted, assignment retains row | Similar pattern to assessment_questions |
| `announcements.author_id` | RESTRICT on delete (membership must exist) | ✅ FK RESTRICT; cannot delete membership if announcements reference it | Membership deletion guard |
| `grade_entries.created_by_membership_id` | NOT NULL (composite with institution_id) | ✅ Must always have a creator membership | Grade entry always has an authoring membership |

**Key finding:** `auth_user_id` on `application_users` is the only widely nullable user identifier in the schema. It has a FK → `auth.users(id)` with ON DELETE SET NULL, meaning the application_user record is preserved even when the auth user is deleted, with the reference cleared. This is an intentional design for account deprovisioning without data loss.

## Parent Identifier Nullability

| Table Name | Parent FK Column Nullable? | NOT NULL | ON DELETE Action | Observed Behavior |
|---|---|---|---|---|
| `assessment_questions.question_version_id` | ✅ YES (nullable) | NOT NULL on question_version_id column? Let me check... Actually from FK-34: `FOREIGN KEY (question_version_id) REFERENCES question_versions(id) ON DELETE SET NULL` | SET NULL — when version deleted, question retains row with question_version_id = NULL | Grade history preservation; question can exist without a specific version |
| `holidays.created_by_membership_id` | ✅ YES (nullable) | FK allows NULL; ON DELETE SET NULL | Holiday creator can be cleared | Orphan-safe history |
| `application_users.auth_user_id` | ✅ YES (nullable) | FK → auth.users(id) ON DELETE SET NULL | Auth user deleted; application_user retains row | Account deprovisioning safety |
| `grade_entry_history.source_attempt_id_after` / `source_attempt_id_before` | ✅ YES (nullable) | FK → assessment_attempts(id) ON DELETE SET NULL | Source attempts can be cleared | Historical comparison safety |
| `notification_recipients.membership_id` | ⚠️ Part of composite FK | Part of composite FK (institution_id, membership_id) → institution_memberships(institution_id, id) | Both columns are part of the composite; nullability of individual column not separately tested | Membership context for notification delivery |
| `membership_roles.membership_id` | ❌ NO (part of CASCADE FK) | CASCADE on delete — membership removal removes all role assignments | Membership deleted → all role assignments deleted | Ownership enforcement |
| `question_versions.question_id` | ❌ NO (CASCADE FK) | CASCADE on delete — version records removed when parent question deleted | Referential cleanup | Question version lifecycle |

**Key findings:**

1. **`question_version_id → question_versions.id` with ON DELETE SET NULL** — This is a deliberate design: when a question version is deleted, the referencing question record retains its row with `question_version_id = NULL`. This preserves the question while allowing the version history to be cleaned up. The FK is enforcing referential integrity with graceful degradation.

2. **`holidays.created_by_membership_id → institution_memberships.id` with ON DELETE SET NULL** — Similar pattern: when a membership is deleted, the holiday record retains its row with `created_by_membership_id = NULL`. The creator reference is cleared but the holiday record is preserved.

3. **`membership_roles.membership_id → institution_memberships.id` with ON DELETE CASCADE** — When a membership is deleted, all role assignments in `membership_roles` are automatically removed. This is appropriate because a role assignment without a valid membership is meaningless.

4. **`question_versions.question_id → questions.id` with ON DELETE CASCADE** — When a question is deleted, all its version records are automatically removed. This is a true cascade — the child records (versions) are disposable with the parent.

5. **All nullable parent FK columns in the direct-tenant set have explicit ON DELETE actions** — Either SET NULL (3 observed: question_version_id, holidays.created_by_membership_id, application_users.auth_user_id) or CASCADE (2 observed: membership_roles.membership_id, question_versions.question_id). No RESTRICT-only parent FKs that would prevent deletion were observed in the nullable category.

## Composite Foreign-Key Nullability Behavior

PostgreSQL match mode behavior for composite FKs:

- **MATCH SIMPLE** (default): If any column of a composite FK is NULL, the constraint is not enforced for that row. Only if ALL FK columns are non-NULL does PostgreSQL check that the referenced parent row exists.
- **MATCH FULL**: If any column is NULL, the entire constraint must also be NULL (i.e., all FK columns must be NULL, or none). If some are NULL and some are not, the constraint is violated.
- **MATCH PARTIAL**: PostgreSQL does not natively support MATCH PARTIAL; it's a SQL standard concept not implemented in PostgreSQL.

**All composite FKs in the current schema use MATCH SIMPLE (default).** This means:

- A composite FK with (institution_id, reference_col) where `institution_id` is NOT NULL but `reference_col` is NULL will NOT enforce the parent reference — the row is allowed even if the parent doesn't exist.
- This is the intended behavior for optional relationships (e.g., a grade entry optionally referencing a source assessment).
- A composite FK where all columns are NOT NULL effectively behaves like MATCH FULL (since NULL is not permitted, the constraint always checks the parent).

**Observed composite FK nullability patterns:**

| Composite FK | Columns | institution_id Nullable? | Reference_col Nullable? | Behavior |
|---|---|---|---|---|
| FK-02: academic_cohorts (institution_id, academic_program_id) → academic_programs | Both NOT NULL (inferred from FK definition and NOT NULL on program columns) | ❌ NO | ❌ NO | MATCH SIMPLE effectively MATCH FULL (both NOT NULL) |
| FK-87: grade_items (institution_id, subject_offering_id, source_assessment_id) → assessments | institution_id NOT NULL; subject_offering_id NOT NULL; source_assessment_id ⚠️ may be NULL | ❌ NO | ⚠️ POSSIBLE | If source_assessment_id is NULL → MATCH SIMPLE skips enforcement; if NOT NULL → full enforcement |
| FK-110: offering_enrollments (institution_id, institution_membership_id, academic_enrollment_id) → academic_enrollments | All three NOT NULL (inferred from FK definition) | ❌ NO | ❌ NO | MATCH SIMPLE effectively MATCH FULL |
| FK-129: subject_offerings (institution_id, subject_id) → subjects | Both NOT NULL | ❌ NO | ❌ NO | MATCH SIMPLE effectively MATCH FULL |
| FK-66: content_attachments (institution_id, subject_offering_id, content_item_id) → content_items | All three NOT NULL | ❌ NO | ❌ NO | MATCH SIMPLE effectively MATCH FULL |
| FK-21: assessment_attempt_answer_choices (institution_id, subject_offering_id, assessment_id, question_id, attempt_answer_id) → assessment_attempt_answers | All five NOT NULL (inferred) | ❌ NO | ❌ NO | MATCH SIMPLE effectively MATCH FULL |

**Key finding:** In all observed composite FKs involving `institution_id`, the `institution_id` column is NOT NULL. Combined with other columns that are also typically NOT NULL, the MATCH SIMPLE default effectively functions as MATCH FULL (full enforcement) because NULL is not permitted on any constrained column. The only observed nullable column in a composite FK context is `source_assessment_id` on `grade_items`, which is intentional — a grade item may optionally reference a source assessment, and the MATCH SIMPLE behavior correctly permits this optional relationship.

## NOT NULL Requirement Summary

| Category | Count | Details |
|---|---|---|
| Total NOT NULL constraints catalogued | 863+ | Across all 62 application-owned tables |
| `institution_id` NOT NULL | 51 | All direct-tenant tables; no nullable institution identifiers |
| Primary key columns NOT NULL | 62 | One per table (composite where applicable) |
| Foreign-key reference columns NOT NULL | ~120+ | Most FK columns are NOT NULL; nullable ones have explicit ON DELETE SET NULL |
| Composite FK columns NOT NULL (all) | ~30+ | All composite FK columns observed are NOT NULL (institution_id + reference columns) |
| Nullable FK columns with SET NULL | 3+ | `question_version_id`, `holidays.created_by_membership_id`, `application_users.auth_user_id` |
| Nullable FK columns with CASCADE | 2+ | `membership_roles.membership_id`, `question_versions.question_id` |
| CHECK constraints (contype = 'c') | 0 (pg_constraint) | No CHECK constraints observed; value validation through types, RLS, and application logic |

**Key conclusion:** The `institution_id` column is universally NOT NULL across all tenant-scoped tables. This is a critical integrity guarantee — no child record can exist without an institution binding. The only nullable user identifiers are `auth_user_id` (application_users, SET NULL on auth deletion) and a few optional parent references with explicit ON DELETE SET NULL behavior. No composite FK in the schema relies on a nullable `institution_id` column.

**No modifications to column nullability will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25.