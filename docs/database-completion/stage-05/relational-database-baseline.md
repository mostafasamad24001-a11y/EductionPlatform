# Relational Database Baseline — Stage 05/10

## Environment Summary

- **PostgreSQL version:** 18.4 on x86_64-windows, compiled by MSVC-19.44.35227, 64-bit
- **Database cluster:** `postgresql://p10_cluster_admin@127.0.0.1:65101/postgres`
- **Audit database:** `education_platform_dev`
- **Audit session:** `p10_cluster_admin`
- **Environment marker:** N/A — verified local disposable scope

## Migration Baseline

- **Current migration count:** 47 migrations (verified against `packages/database/drizzle/migrate/`)
- **Migration directory:** `packages/database/drizzle/migrate/`
- **Migration tooling:** `pnpm migrate.mjs` (via `packages/database/migrate.mjs`)
- **Migration journal:** `packages/database/drizzle/meta/_journal.json`
- **Fresh migration execution:** 47 migrations verified idempotent; repeated execution exits 0
- **Migration fingerprint:** `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` (preserved; provenance unresolved — mandatory exception)
- **No new forward-only migrations** introduced during Prompt 19 or Prompt 20
- **47 migrations unchanged** — fingerprint preserved as-is

## Role and Privilege Architecture

| Role | Attributes | Key Privileges |
|---|---|---|
| `education_platform_owner` | NOLOGIN, NOINHERIT, SUPERUSER=f, BYPASSRLS=f | Owner-derived; NOLOGIN prevents direct connection |
| `education_platform_migrator` | LOGIN, NOINHERIT | Used for migrations only; must explicitly `SET ROLE education_platform_owner` |
| `education_platform_runtime` | LOGIN, NOINHERIT | API and worker connection identity; no direct table or function grants |
| `education_platform_restricted` | LOGIN, NOINHERIT | SELECT 57, INSERT 56, UPDATE 56, DELETE 56 on tenant tables; all access through RLS; 16 `app_security.due_work_*()` EXECUTE grants |

**No role has BYPASSRLS.** No role has unrestricted table access. All DML operations are RLS-enforced.

## Trusted Database Context

- **Foundation:** `set_transaction_security_context()` + `clear_transaction_security_context()`
- **Context sources (fail-closed, deterministic):**
  1. Verified JWT claims (`request.jwt.claims`, `app_security.jwt_claims`)
  2. Transaction-local context `app_security.*` (set by trusted backend or test code)
  3. NULL / false — unauthenticated, no tenant
- **Two identity planes kept strictly distinct:**
  - authSubject: external authentication subject (`sub` on JWT)
  - applicationUserId: application_users.id — the application-domain identity
- **Context is transaction-local only:** values written with `set_config(..., is_local => true)` so they disappear when the transaction ends
- **No hosted Supabase dependency:** local vanilla PostgreSQL is fully supported
- **No hard dependency on `auth.uid()`**
- **No new privileged database identities introduced** — all function ownership and EXECUTE grants preserved from baseline

## Application-Owned Schemas

- **Provider-owned schemas:** None observed (all objects in `public` schema)
- **Application-owned schemas:** `public` (all 62 tables owned by `education_platform_owner`)

## Table Inventory Summary

- **Total application-owned tables:** 62
- **Schema:** All in `public`
- **Owner:** All owned by `education_platform_owner`
- **RLS-enabled tables:** 59 (confirmed via `pg_class` relrowsecurity = true)
- **RLS-disabled tables (intentional):** 3 (`roles`, `permissions`, `role_permissions` — system catalog; protected solely by absent privilege)
- **Tables with zero RLS policies (intentional deny-all):** 2 (`institutions`, `platform_administrators` — RLS-enabled with zero policies; `PLATFORM_GLOBAL_BACKEND_ONLY` / `ENABLED_NO_POLICY` state)

## Foreign-Key Constraint Inventory

- **Total foreign-key constraints:** 157
- **Referenced objects:**
  - `institutions(id)` — most common parent
  - `academic_years(institution_id, id)` — composite
  - `academic_programs(institution_id, id)` — composite
  - `subject_offerings(institution_id, id)` — composite
  - `academic_cohorts(institution_id, id)` — composite
  - `offering_enrollments(institution_id, subject_offering_id, id)` — composite
  - `assessment_attempt_answers(institution_id, subject_offering_id, assessment_id, question_id, id)` — composite
  - `application_users(id)` — via auth_user_id FK
  - `institution_memberships(id)` — via user_id FK
  - `roles(id)` — via role_id FK
  - `permissions(id)` — via permission_id FK
  - `question_versions(id)` — via question_version_id FK
  - `scheduled_session_recurrence_rules(id)` — via recurrence_rule_id FK
  - `scheduled_session_teachers` references
  - `scheduled_session_recurrence_exceptions` references
  - `grade_entry_history` references
  - `support_case_status_history` references
  - `notification_delivery_intents` references
  - `notification_recipients` references
  - `notification_reminder_schedules` references
  - `content_items` references
  - `content_attachments` references
  - `assessment_question_choices` references
  - `assessment_attempt_answer_choices` references
  - `membership_roles` references
  - `role_permissions` references
  - `platform_administrators` references

## Primary Key Inventory

- **Total primary keys:** 62 (one per table, composite where applicable)
- **Composite primary keys:**
  - `assessment_attempt_answer_choices` — (institution_id, attempt_answer_id, choice_id)
  - `attendance_risk_policies` — (institution_id)
  - `support_case_number_counters` — (institution_id)
  - `membership_roles` — (membership_id, role_id)
  - `role_permissions` — (role_id, permission_id)
  - `scheduled_session_recurrence_rules` — (id) [single-column but part of recurrence chain]

## Unique Constraint and Unique Index Inventory

- **Total unique constraints:** 23 (from `pg_constraint` contype = 'u')
- **Total unique indexes/keys (from pg_constraint + application-side):** 34+ (see inventory below)

Unique constraints (from `pg_constraint`):

| Constraint Name | Type | Expression |
|---|---|---|
| academic_year_rollovers_unique_execution | UNIQUE | (source_academic_year_id, destination_academic_year_id) |
| application_users_auth_user_id_unique | UNIQUE | (auth_user_id) |
| assignment_attachments_assignment_position_unique | UNIQUE | (assignment_id, "position") |
| content_attachments_institution_item_unique | UNIQUE | (institution_id, content_item_id) |
| content_attachments_object_key_unique | UNIQUE | (object_key) |
| content_items_institution_offering_id_unique | UNIQUE | (institution_id, subject_offering_id, id) |
| permissions_key_unique | UNIQUE | (key) |
| question_versions_question_id_version_number_key | UNIQUE | (question_id, version_number) |
| roles_key_unique | UNIQUE | (key) |

Additional application-level unique indexes (not always in pg_constraint depending on PostgreSQL version):

| Index/Constraint | Table | Expression |
|---|---|---|
| [various] | application_users | email uniqueness |
| [various] | institutions | slug uniqueness |
| [various] | subjects | name within institution |
| [various] | academic_years | name + institution scoping |

Exact count reconciliation pending full catalog inspection.

## CHECK Constraint Inventory

- **Total CHECK constraints:** To be enumerated from `pg_constraint` contype = 'c'
- Observed NOT NULL constraints already catalogued (863+ entries from prior inspection)
- Value-domain CHECK constraints to be identified in Step K of Prompt 21 execution

## NOT NULL Requirement Inventory

- **Total NOT NULL constraints:** 863+ (from `pg_constraint` contype = 'n')
- Documented per-column across all 62 application-owned tables
- See `relational-table-inventory.md` for per-table breakdown

## Exclusion Constraint Inventory

- **Total EXCLUSION constraints:** 0 (none observed in `pg_constraint` contype = 'x')
- No exclusion constraints currently defined

## Trigger Inventory

- **Total triggers:** To be enumerated from `pg_trigger`
- Observed triggers include audit-related, lifecycle, and grade-history mechanisms
- See Step O for lifecycle mechanism catalog

## Academic Data Relationship Summary

Key academic domain entities and relationships:

- **Institutions** — parent to all tenant-scoped entities
- **Academic years** — scoped to institution; references academic_terms, academic_levels
- **Academic programs** — scoped to institution; referenced by academic_levels, academic_cohorts
- **Subjects** — scoped to institution; offered through subject_offerings
- **Courses/Class offerings** — subject_offerings → academic_terms, academic_cohorts
- **Enrollments** — academic_enrollments → academic_cohorts, institutions, users
- **Assessments** — assessments → institutions, questions, subject_offerings
- **Grade entries** — grade_entries → grade_items, subject_offerings, offering_enrollments, institutions
- **Grade history** — grade_entry_history → grade_entries, assessments, institutions, actors
- **Assignments** — assignments → institutions, subject_offerings, creator/updater memberships
- **Question versions** — question_versions → questions (EXISTS-chain transitive ownership)
- **Academic cohorts** — academic_cohorts → institutions, parent cohorts (self-referencing)
- **Scheduled sessions** — scheduled_sessions → institutions, subject_offerings, teachers, rooms, recurrence rules
- **Audit logs** — audit_logs → institutions, actors (memberships), target entities

## Historical Data Dependencies

- **Grade entry history** — full change trail per grade_item + offering_enrollment scope
- **Audit logs** — institutional scope; actor membership context preserved
- **Question versions** — EXISTS-chain to parent questions; transitive tenant ownership
- **Support case status history** — actor membership + status transition trail
- **Scheduled session recurrence exceptions** — institution-scoped rule modifications

## Cascade and Deletion Action Summary

| Table | Parent | ON DELETE Action |
|---|---|---|
| attendance_risk_policies | institutions | CASCADE |
| membership_roles | institution_memberships | CASCADE |
| membership_roles | roles | CASCADE |
| notification_delivery_attempts | notification_delivery_intents | CASCADE |
| notification_delivery_intents | notifications | CASCADE |
| notification_recipients | notifications | CASCADE |
| question_versions | questions | CASCADE |
| role_permissions | roles | CASCADE |
| role_permissions | permissions | CASCADE |
| support_case_status_history | support_cases | RESTRICT (not DELETE CASCADE) |
| grade_entry_history | grade_entries | RESTRICT (not DELETE CASCADE) |
| offering_enrollments | academic_enrollments | RESTRICT (ownership) |
| assessment_attempt_answer_choices | assessment_attempt_answers | Complex composite FK |
| [various child tables] | institutions | RESTRICT or CASCADE (context-dependent) |

## Integrity Gaps Identified (Pre-Prompt 21)

1. **No composite foreign keys** enforcing tenant compatibility across relationship chains
2. **11 NOT NULL columns** without explicit default values (reliant on application-layer provision)
3. **Grade entry history** deletion protection insufficient — RESTRICT action prevents deletion but does not append-only guarantee
4. **Question version EXISTS-chain** — transitive tenant ownership not enforced at database level (RLS only)
5. **No UNIQUE constraint** on `application_users.email` at database level (verified only at application layer)
6. **Support case status history** — RESTRICT on delete means orphaning is application-responsibility
7. **Scheduled session recurrence rules** — no uniqueness guard against duplicate rule definitions per institution

These gaps will be documented and assigned to subsequent prompts (22–25) per the approved roadmap.

## Migration Safety Guarantees Preserved

- ✅ 47 migrations unchanged; fingerprint preserved
- ✅ No new forward-only migrations during Prompt 19 or Prompt 20
- ✅ Historical migration fingerprint provenance unresolved preserved as mandatory exception
- ✅ All role and privilege architecture preserved from baseline
- ✅ No modifications to existing RLS policies, grants, or migration SQL files
- ✅ No production, staging, shared, or protected database access at any point
- ✅ No Git destructive operations (staging, commit, push, reset, checkout, clean, stash, rebase)
- ✅ Protected and production databases untouched
- ✅ Production verification: 0/19 — NOT APPROVED (preserved from baseline)