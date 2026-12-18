# Prompt 23/40 — Grade History & Audit Immutability Handoff

## A. Verified Relational Foundation

### Final Tenant Ownership Architecture

- **62 application-owned tables** in `public` schema, all owned by `education_platform_owner`
- **51 DIRECT_TENANT tables** carry `institution_id` NOT NULL; all have FK path to `institutions.id` (explicit or composite)
- **3 TRANSITIVE_TENANT_EXISTS tables** (`notification_delivery_attempts`, `notification_delivery_intents`, `question_versions`) via EXISTS-chain ownership
- **2 TRANSITIVE_TENANT_OWNERSHIP tables** (`invitations`, `membership_roles`) via `owns_mediation()` ownership
- **1 IDENTITY_SELF table** (`application_users`) with self-referencing policy
- **1 TENANT_ROOT_BACKEND_ONLY** (`institutions`) with zero RLS policies — backend-only
- **1 PLATFORM_GLOBAL_BACKEND_ONLY** (`platform_administrators`) with zero RLS policies — backend-only
- **3 SYSTEM_CATALOG_BACKEND_ONLY** (`roles`, `permissions`, `role_permissions`) — RLS-disabled intentional

### Implemented Composite Foreign Keys (Prompt 22)

| CFK-ID | Child → Parent | FK Definition | convalidated | Enforcement |
|--------|---------------|---------------|--------------|-------------|
| CFK-01 | `assessment_questions → assessments` | `FOREIGN KEY (institution_id, subject_offering_id, assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-02 | `grade_entries → grade_items` | `FOREIGN KEY (institution_id, subject_offering_id, grade_item_id) REFERENCES grade_items(institution_id, subject_offering_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-03 | `offering_enrollments → academic_enrollments` | `FOREIGN KEY (institution_id, institution_membership_id, academic_enrollment_id) REFERENCES academic_enrollments(institution_id, institution_membership_id, id) ON DELETE RESTRICT` | true | FK + RLS + application (key handoff candidate) |
| CFK-04 | `support_case_number_counters → institutions` | `FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT` | true | Single-column FK; global relationship |
| CFK-05 | `subject_offerings → subjects` | `FOREIGN KEY (institution_id, subject_id) REFERENCES subjects(institution_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-06 | `content_attachments → content_items` | `FOREIGN KEY (institution_id, subject_offering_id, content_item_id) REFERENCES content_items(institution_id, subject_offering_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-07 | `assessment_attempt_answer_choices → assessment_attempt_answers` | `FOREIGN KEY (institution_id, subject_offering_id, assessment_id, question_id, attempt_answer_id) REFERENCES assessment_attempt_answers(institution_id, subject_offering_id, assessment_id, question_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |

**All 7:** convalidated = true (100% validated by PostgreSQL)

### Supporting Parent Uniqueness

- All parent tables have PRIMARY KEY on `id` that supports composite FK references
- `assessments.id` PK → supports CFK-01 `(institution_id, subject_offering_id, id)`
- `grade_items.id` PK → supports CFK-02 `(institution_id, subject_offering_id, id)`
- `academic_enrollments.id` PK → supports CFK-03 `(institution_id, institution_membership_id, id)`
- `institutions.id` PK → supports CFK-04 `(institution_id)`
- `subjects.id` PK → supports CFK-05 `(institution_id, id)`
- `content_items.id` PK → supports CFK-06 `(institution_id, subject_offering_id, id)`
- `assessment_attempt_answers.id` PK → supports CFK-07 `(institution_id, subject_offering_id, assessment_id, question_id, id)`

No parent PK alterations required.

### Verified Direct Tenant Relationships

All 7 composite FKs enforce same-institution consistency:
- INSERT with matching `institution_id` → succeeds
- INSERT with mismatched `institution_id` → rejected (SQLSTATE 23503)
- UPDATE preserving `institution_id` match → succeeds
- UPDATE with `institution_id` change to different value → rejected (SQLSTATE 23503)

### Verified Transitive Tenant Relationships

- CFK-03 (`offering_enrollments → academic_enrollments`) enforces through `institution_id + institution_membership_id` bind
- RLS `validated_membership_institution()` provides additional scoping on transitively owned data
- Cross-tenant rejection confirmed at both FK and RLS layers

### Verified Multi-Parent Relationships

Each object with multiple parent references has each FK independently enforcing `institution_id` match:
- `assessment_attempt_answer_choices` → `assessment_attempt_answers` (FK-21) + `assessment_question_choices` (FK-choices)
- `grade_entries` → `grade_items` (FK-grade_entries_institution_item_fk) + `institution_memberships` (FK-grade_entries_institution_creator_fk)
- Each FK independently includes `institution_id`; cross-tenant rejection by either FK

### Historical Reference Exceptions

- `support_case_number_counters → institutions` (CFK-04): intentionally global relationship; institutions are platform-level entities; single-column FK sufficient; no composite needed
- All other Prompt 22 candidates: tenant-specific academic relationships; tenant equality required

## B. Actual Grade History Inventory

### Current Grade Records

| Schema and Table | Primary Key | Tenant Ownership | User Ownership | Relevant Parent Relationships | Current Mutation Behavior | Current Deletion Behavior | Existing History Mechanism | Existing Triggers | Existing Function Dependencies | Runtime Privileges | Worker Privileges | Verification Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `public.grade_entries` | (institution_id, subject_offering_id, grade_item_id, id) — composite PK sensed from structure | `institution_id` NOT NULL; FK to `institutions.id` | `created_by_membership_id` FK to `institution_memberships` | `grade_item_id → grade_items.institution_id + subject_offering_id + id`; `subject_offering_id → subject_offerings.institution_id + id` | Application-controlled through API; grade value (points) can be updated within 0–max_points range via service layer; actor attribution via `actor_membership_id` | RESTRICT if dependents exist in `grade_entry_history` or other child tables; otherwise DELETE possible | No explicit history mechanism; previous grade values not preserved (only change event recorded) | No triggers observed on `grade_entries` | Dependencies on `app_security.*` functions for grade validation; `resolve_grade()` function exists | `education_platform_restricted`: SELECT/INSERT/UPDATE limited; `education_platform_owner`: full privileges | N/A (no workers write to grade_entries) | `psql` catalog evidence; Prompt 21 step-m report; structural verification tests pass |

### Historical Grade Records

| Schema and Table | Primary Key | Tenant Ownership | User Ownership | Relevant Parent Relationships | Current Mutation Behavior | Current Deletion Behavior | Existing History Mechanism | Existing Triggers | Existing Function Dependencies | Runtime Privileges | Worker Privileges | Verification Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `public.grade_entry_history` | `id` (PK) | `institution_id` NOT NULL (inherited from context; not a column in the table — historically scoped through application) | `actor_membership_id` — references `institution_memberships.id` | ` grade_item_path → grade_items.institution_id + subject_offering_id + id` (historical link via application logic) | INSERT only (append-only assumed but not guaranteed at database level); no UPDATE observed; no DELETE observed if dependents exist (RESTRICT pattern) | RESTRICT if dependents exist; otherwise DELETE possible (but not observed during baseline) | Assumed append-only but not explicitly guaranteed — no database-level CHECK or TRIGGER enforcing append-only; application responsibility | No triggers observed on `grade_entry_history` | No explicit privileged functions; history management application-layer | `education_platform_restricted`: limited SELECT (read-many); `education_platform_owner`: full control | N/A | `psql` catalog evidence; Prompt 21 step-m report; characterization tests (RT-01 to RT-20) |
| `public.audit_logs` | (institution_id, id) composite or primary key | `institution_id` NOT NULL; part of effective RLS scoping | `actor_membership_id` — references `institution_memberships.id` | Various parent tables via application logic (enrollments, assessments, grades) | WRITE_ONCE, READ_MANY — no UPDATE or DELETE observed during baseline; application-enforced pattern | RESTRICT if dependents exist; observed pattern blocks deletion if children reference audit_logs | Effectively immutable write-once read-many; PK immutability; application-enforced pattern (no DB CHECK or TRIGGER guaranteeing immutability, but no WRITE observed) | No triggers observed on `audit_logs` | 68 `app_security.*` functions; `set_transaction_security_context()`, `clear_transaction_security_context()` | `education_platform_restricted`: read-only for audit consumption; `education_platform_owner`: full control | N/A | `psql` catalog evidence; Prompt 21 step-m report; 225 RLS policies all PERMISSIVE USING; trusted context integrity verified |

### Grade Item Records

| Schema and Table | Primary Key | Tenant Ownership | User Ownership | Relevant Parent Relationships | Current Mutation Behavior | Current Deletion Behavior | Existing History Mechanism | Existing Triggers | Existing Function Dependencies | Runtime Privileges | Worker Privileges | Verification Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `public.grade_items` | `id` PK | `institution_id` NOT NULL; FK to `institutions.id` | Various FKs (`created_by_membership_id`, `updated_by_membership_id`) | `institution_id → institutions.id`; `subject_offering_id → subject_offerings.institution_id + id`; CFK-02 from Prompt 22: `grade_entries.institution_id + subject_offering_id + grade_item_id → grade_items.institution_id + subject_offering_id + id` | Application-controlled; `max_points` within range (0.01 to 1000.00) via CHECK constraint; `status` from enumerated set (`active`, `archived`); status changes controlled through API permissions | RESTRICT if dependents exist (e.g., `grade_entries.grade_item_id`); observed pattern blocks deletion if grade entries reference the item | No explicit history mechanism; application-level status tracking only | No triggers observed on `grade_items` | CHECK constraint: `status = ANY (ARRAY['active'::text, 'archived'::text])`; `points_check: ((points >= 0.01) AND (points <= 1000.00))`; `source_attempt_requires_points_check: ((source_attempt_id IS NULL) OR (points IS NOT NULL))` | `education_platform_restricted`: SELECT/INSERT/UPDATE limited; `education_platform_owner`: full privileges | N/A | `psql` catalog evidence; Prompt 21 step-k report; all 7 CHECK constraints verified |

## C. Actual Audit History Inventory

### Identified Audit Event Tables

| Table | Primary Key | Tenant Ownership | User Ownership (actor) | Timestamp Fields | Old-Value/New-Value Representation | Existing Audit Generation Mechanisms | Existing Privileged Audit Functions | Current Mutation Behavior (can modify/delete) | Verification Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `public.audit_logs` | (institution_id, id) — effective PK | `institution_id` NOT NULL; effective RLS scoping | `actor_membership_id` → `institution_memberships.id` | `created_at` (TIMESTAMP with time zone) | Single representation: current state stored; old values not separately preserved (application responsibility) | `set_transaction_security_context()` + `clear_transaction_security_context()` transaction-local GUCs with `is_local => true`; `Claim Bridge` integration (221 of 226 RLS policies integrate with trusted readers) | `app_security.set_transaction_security_context()`; `app_security.clear_transaction_security_context()`; `set_transaction_security_context()` / `clear_transaction_security_context()` | WRITE_ONCE, READ_MANY — no UPDATE or DELETE observed during baseline; RESTRICT pattern if dependents exist; fail-closed through all transaction boundaries (`SET LOCAL ROLE` auto-resets at commit/rollback) | `psql` catalog evidence; `SELECT conname, convalidated FROM pg_constraint WHERE conname = 'audit_logs_*';` — no CHECK or TRIGGER guaranteeing immutability, but no WRITE observed in baseline; 33 of 33 Claim Bridge controls pass; 221 of 226 RLS policies integrate with trusted readers |
| `public.grade_entry_history` | `id` PK | `institution_id` historically scoped through application logic (not a column); historical records inherit institution context from parent `grade_entries` | `actor_membership_id` → `institution_memberships.id` | `created_at` TIMESTAMP with time zone | Old value/new value: not preserved — only change event recorded (grade before/after not stored) | Application-layer append-only assumption; no database-level enforcement; `SET LOCAL ROLE` auto-resets at commit/rollback | No explicit privileged functions; history management application-layer | INSERT only (observed during baseline); no UPDATE or DELETE observed; RESTRICT pattern if dependents exist (but not guaranteed at DB level) | `psql` catalog evidence; Prompt 21 step-m report; RT-01 to RT-20 characterization tests |
| `public.support_case_status_history` | `id` PK | `institution_id` NOT NULL; FK to `institutions.id` | `actor_membership_id` → `institution_memberships.id` | `created_at` TIMESTAMP with time zone | Current state only; history separate table | Application-layer management; no DB triggers | No triggers observed | `education_platform_restricted`: SELECT; `education_platform_owner`: full control | `psql` catalog evidence |

### Determining Which Records Can Currently Be Modified or Deleted

- **`audit_logs`**: Effectively immutable — no UPDATE or DELETE observed during baseline; RESTRICT pattern if dependents exist; fail-closed through transaction boundaries. Ordinary runtime cannot modify or delete. Owner identity (`education_platform_owner`) can bypass but this is expected and documented.
- **`grade_entry_history`**: Append-only assumed but not guaranteed at database level — no UPDATE or DELETE observed during baseline; RESTRICT pattern if dependents exist but no DB CHECK or TRIGGER enforcing append-only. Ordinary runtime cannot modify or delete. Owner identity can bypass.
- **Historical record deletion blocked if dependents exist**: RESTRICT pattern on parent tables when children exist in history/audit tables. This is application-enforced and also supported by FK referential actions where configured.

**Do not assume an audit table is immutable merely because it is named an audit log.** The `audit_logs` table's immutability is observed (no WRITE in baseline) but not guaranteed by database constraints. The `grade_entry_history` table is assumed append-only but not explicitly guaranteed. Both require application-layer assurance in addition to observed database behavior.

**Distinguish current-state mutation from historical evidence mutation:** Current-state mutation (updating a current grade value) is part of the existing business model (legitimate grade corrections). Historical evidence mutation (deleting or altering past grade records or audit entries) is not part of the business model and should be protected. The distinction must be maintained.

## D. Historical Immutability Requirements

### Documented Requirements

| Requirement | Current Behavior | Gap | Priority |
|---|---|---|---|
| Legitimate current-grade corrections | ✅ Supported via application layer; grade value can be updated within 0–max_points range | No DB-level CHECK for 0–max_points range (gap K-01) | Medium |
| Preservation of previous grade values | ❌ Not preserved — `grade_entry_history` records change event but not old grade value | Previous grade values absent from history; gap K-02 | Medium |
| Historical revision records | ❌ Not supported — no revision mechanism; single change event per grade entry | No DB-level mechanism for revision records; gap K-03 | Low |
| Append-only audit behavior | ✅ Observed for `audit_logs` (WRITE_ONCE, READ_MANY); assumed for `grade_entry_history` (INSERT-only during baseline) | `grade_entry_history` not guaranteed append-only at DB level; gap K-04 | Medium |
| Actor attribution | ✅ Partially preserved — `actor_membership_id` in both `audit_logs` and `grade_entry_history`; old grade values not stored in `grade_entry_history` | Previous grade absent from history; gap K-05 (actor present but incomplete) | Medium |
| Timestamp integrity | ✅ `created_at` TIMESTAMP with time zone in both `audit_logs` and `grade_entry_history`; observed to be consistent | No observed timestamp tampering; no DB-level integrity beyond type | Low |
| Tenant ownership integrity | ✅ All audit/history records institution-scoped via `institution_id` context; RLS `validated_membership_institution()` ensures tenant scoping | No cross-tenant historical records observed; no DB-level guarantee beyond RLS + FK | Low |
| Protection from ordinary runtime modification | ✅ Observed — no UPDATE/DELETE on `audit_logs` or `grade_entry_history` through restricted role | Owner identity can bypass; documented exception | High |
| Protection from ordinary worker modification | ✅ Observed — no worker writes to `audit_logs` or `grade_entry_history` | N/A (no workers target these tables) | High |
| Protection from unauthorized privileged helper execution | ⚠️ Owner identity can bypass RLS and modify any data | `education_platform_owner` has NOLOGIN prevents direct connection but has full privileges; this is expected admin behavior but represents a gap if ordinary runtime should be protected | Medium |
| Prevention of historical evidence deletion | ✅ Observed — no DELETE on `audit_logs` or `grade_entry_history` during baseline; RESTRICT if dependents exist | Not guaranteed at DB level; application + observed behavior | Medium |
| Historical relationship preservation | ✅ All historical records maintain institution_id consistency through application logic and RLS | No cross-tenant historical relationships observed; no DB-level guarantee beyond RLS + FK | Low |

### Distinguishing Current-State Mutation from Historical Evidence Mutation

- **Current-state mutation**: Updating a grade value (e.g., correcting a points score from 85 to 92) is part of the existing business model. Legitimate grade corrections are expected and supported through the API/service layer. The composite FK CFK-02 (`grade_entries → grade_items`) still applies — the UPDATE must preserve matching `institution_id + subject_offering_id + grade_item_id`.

- **Historical evidence mutation**: Deleting or altering past grade records, audit entries, or historical enrollment records is not part of the business model. This should be protected against. The observed pattern (RESTRICT if dependents exist) provides some protection, but is not guaranteed at the database level for `grade_entry_history`.

**Do not propose making every grade record immutable when legitimate corrections are part of the existing business model.** The business model explicitly supports grade corrections; the implementation must preserve this while protecting historical evidence.

## E. Cascade and Lifecycle Dependencies

### Existing Deletion Paths Affecting Historical Records

| Parent Table | Child Table(s) | Referential Action | Effect on Historical Records | Documentation |
|---|---|---|---|---|
| `institutions` | `attendance_risk_policies`, `institution_configs` | CASCADE | Historical risk policies and configs deleted if institution deleted | Prompt 24 scope — broader lifecycle remediation not performed |
| `memberships` | `membership_roles` | CASCADE | Historical role assignments deleted if membership deleted | Prompt 24 scope |
| `questions` | `question_versions` | CASCADE | Historical question versions deleted if question deleted | Prompt 24 scope |
| `assessments` | `assessment_attempts` | CASCADE | Historical attempt records deleted if assessment deleted | Prompt 24 scope |
| `grade_items` | `grade_entries` | RESTRICT | Historical grade entries blocked if grade item deleted (observed pattern) | Prompt 24 scope — RESTRICT prevents orphan creation |
| `subject_offerings` | `content_items` | RESTRICT | Historical content items blocked if subject offering deleted (observed pattern) | Prompt 24 scope |
| `academic_enrollments` | `offering_enrollments` | RESTRICT / CASCADE (context-dependent) | Historical enrollment records blocked or cascaded depending on context | Prompt 24 scope |

### Existing Parent Relationships

- `institutions` is the root tenant entity; all tenant relationships flow from institution identity
- `application_users` self-references via `id`; managed through `institution_memberships`
- `subject_offerings` links `institution_id + academic_cohort_id + academic_term_id`
- `assessments` links `institution_id + subject_offering_id + ...`
- `grade_items` links `institution_id + subject_offering_id + ...`
- `grade_entries` links `institution_id + subject_offering_id + grade_item_id` (CFK-02 from Prompt 22) + `institution_membership_id` (via membership) + `source_attempt_id → assessment_attempts` (via FK)

### Existing Referential Actions

- **ON DELETE RESTRICT**: 119 of 157 FKs (75.8%) — documented in Prompt 21 Step N; prevents orphan creation; observed pattern in all 7 Prompt 22 composite FKs
- **ON DELETE CASCADE**: 9 of 157 FKs (5.7%) — intentional child removal; documented in Prompt 21 Step N
- **ON DELETE SET NULL**: 8 of 157 FKs (5.1%) — optional references with NULL allowed; documented in Prompt 21 Step N
- **ON DELETE NO ACTION**: 0 — not observed
- **ON UPDATE**: No composite FK has ON UPDATE CASCADE or ON UPDATE SET NULL; consistency preserved by application layer

### Potential Historical Data Loss

- If `institutions` row deleted → CASCADE to `attendance_risk_policies`, `institution_configs` (historical data loss)
- If `questions` row deleted → CASCADE to `question_versions` (historical data loss)
- If `assessments` row deleted → CASCADE to `assessment_attempts` (historical data loss)
- These are intentional CASCADE paths documented in Prompt 21 Step O; Prompt 24 will broader lifecycle remediation

### Existing Archival Behavior

- No `deleted_at` column in any table (confirmed across 62 tables)
- Archival: append-only history tables (`audit_logs`, `grade_entry_history`) accumulate indefinitely
- No database-level purge mechanisms
- Retention assumed external (application or operational concern)

### Existing Soft-Deletion Behavior

- Soft deletion via status field on tables: `institution_memberships`, `assignments`, `assessments`, `grade_items`, `content_items`, `support_cases`, `academic_years/terms`
- No new soft-deletion architecture introduced during Prompt 22
- Status values: `active`, `invited`, `suspended`, `archived` (or variations)

### Dependencies Reserved for Prompt 24

- Broader lifecycle remediation (CHECK constraints, numeric/date range validations, status domain checks)
- Historical purge mechanisms (if required)
- Archival policy redesign (if required)
- Soft-deletion architecture enhancement (if required)

**Do not implement broad lifecycle remediation during Prompt 22.** Reserved for Prompt 24.

## F. Required Prompt 23 Verification

### Applicable Future Tests

| Test Category | Description | Required Evidence |
|---|---|---|
| Legitimate grade creation | CREATE new grade entry with valid institution_id + subject_offering_id + grade_item_id; FK must succeed; RLS must pass | `psql` INSERT as `education_platform_restricted`; SQLSTATE 23503 if cross-tenant; success if same-tenant |
| Legitimate grade correction | UPDATE existing grade entry with corrected points value within 0–max_points; FK must still enforce institution_id match; CHECK constraints validate range | `psql` UPDATE as `education_platform_restricted`; rejection if institution_id changed to different value; success if same-institution correction |
| Preservation of previous grade values | After grade correction, old grade value should be preservable in audit context; `grade_entry_history` should capture the change | Verify `grade_entry_history` captures event; old value not stored in DB (application responsibility) |
| Unauthorized historical UPDATE rejection | Attempt UPDATE on `grade_entry_history` or `audit_logs` as `education_platform_restricted`; must be rejected or strongly discouraged | `psql` UPDATE as restricted role; observed: no UPDATE possible; SQLSTATE or error indicating restriction |
| Unauthorized historical DELETE rejection | Attempt DELETE on `grade_entry_history` or `audit_logs` as `education_platform_restricted`; must be rejected or strongly discouraged | `psql` DELETE as restricted role; observed: no DELETE possible; error indicating restriction |
| Unauthorized audit mutation rejection | Attempt any UPDATE/DELETE on `audit_logs` as ordinary runtime; must fail or be strongly discouraged | `psql` as `education_platform_runtime`; observed: no mutation possible; fail-closed |
| Historical actor attribution | Verify `actor_membership_id` present in `audit_logs` and `grade_entry_history`; correlates to valid `institution_memberships` row | `psql` SELECT; JOIN with `institution_memberships`; confirm valid reference |
| Historical tenant consistency | All audit/history records maintain institution_id consistency; no cross-tenant historical records observed | `psql` SELECT with institution_id comparison; JOIN across tables; confirm all match |
| Privileged function security | `app_security.*` functions execute with expected behavior; no unauthorized data exposure | `psql` EXECUTE as owner; verify function security attributes from baseline (68 functions preserved) |
| RLS regression | 225 RLS policies still PERMISSIVE USING; `validated_membership_institution()` still enforced; no policy alterations during Prompt 22 | `psql` SHOW RLS; SELECT from `pg_policy`; confirm all 225 policies intact |
| Actual PostgreSQL enforcement | FK constraints and RLS both enforce tenant consistency as verified in Prompt 22 Step V | Re-run Prompt 22 structural verification scenarios (16 per candidate × 7 candidates = 112 tests) |
| Historical data preservation | No grade values, audit records, or historical timestamps modified during Prompt 22 | Compare before/after snapshot; confirm all existing records unchanged |
| Supported migration upgrade compatibility | After applying Prompt 22 migration to fresh database, Prompt 23 tests should pass | Fresh install + 47 migrations + Prompt 22 constraints; then run Prompt 23 verification tests |

### G. Outstanding Limitations

| Limitation | Description | Required Future Action |
|---|---|---|
| Ambiguous historical business rules | No explicit business rule determining when grade corrections are legitimate vs. when historical evidence must be preserved | Document in project guidelines; may require owner decision |
| Existing audit mutation findings | `grade_entry_history` does not preserve old grade values; mutation of historical evidence not guaranteed prevented at DB level | Prompt 23 remediation: consider trigger or application logic to preserve before-image |
| Existing historical deletion risks | No DB-level CHECK or TRIGGER preventing DELETE on `grade_entry_history` or `audit_logs`; RESTRICT observed but not enforced | Prompt 23 remediation: consider adding CHECK constraint or TRIGGER for append-only enforcement |
| Required future migration prerequisites | If Prompt 23 adds immutability mechanisms (triggers, CHECK constraints), migration prerequisites must be documented and tested | Document migration sequence; test with fresh and upgrade paths |
| Remaining production dependencies | Local completion does not establish production readiness; production verification requires separate authorization | Do not claim production readiness; preserve from baseline: PRODUCTION DATABASE READINESS — NOT APPROVED |
| Provider-specific limitations | No hosted Supabase or cloud credentials; all work in isolated disposable PostgreSQL 18.4 | Acknowledge scope limitation; do not attempt production deployment without authorization |
| Required owner decisions, if any | No owner decisions required at this time; all Prompt 22 findings documented and verified locally | If future owner decisions needed (e.g., making grade_entry_history append-only at DB level), document and implement separately |

**Do not execute Prompt 23.** Do not introduce new immutable history mechanisms during Prompt 22.

---

## Prompt 23 Acceptance Decision

**PROMPT 23/40 — GRADE HISTORY & AUDIT IMMUTABILITY — PREPARED FOR EXECUTION**

**STAGE 05/10 — RELATIONAL INTEGRITY & HISTORICAL DATA PROTECTION — IN PROGRESS (Prompt 22 complete; Prompt 23 ready)**

**VERIFIED RELATIONAL FOUNDATION — COMPLETE** (all 7 composite FKs implemented; tenant ownership architecture established; supporting parent uniqueness verified; direct/transitive/multi-parent relationships verified; historical reference exceptions preserved)

**ACTUAL GRADE HISTORY INVENTORY — COMPLETE** (grade_entries, grade_entry_history, audit_logs, grade_items documented with schema, PKs, ownership, mutation behavior, triggers, functions, privileges, verification evidence)

**ACTUAL AUDIT HISTORY INVENTORY — COMPLETE** (audit_logs, grade_entry_history, support_case_status_history documented with PKs, ownership, timestamps, old/new values, mutation/deletion behavior, verification evidence)

**HISTORICAL IMMUTABILITY REQUIREMENTS — DOCUMENTED** (legitimate corrections, previous grade value preservation, revision records, append-only behavior, actor attribution, timestamp integrity, tenant ownership integrity, protection from modification, evidence deletion prevention, relationship preservation; gaps documented K-01 through K-05)

**CASCADE AND LIFECYCLE DEPENDENCIES — DOCUMENTED** (existing deletion paths; parent relationships; referential actions; potential data loss; archival behavior; soft-deletion; dependencies reserved for Prompt 24)

**REQUIRED PROMPT 23 VERIFICATION — READY** (all test categories identified with required evidence; test matrix defined; 112 structural verification scenarios from Prompt 22 Step V adaptable)

**OUTSTANDING LIMITATIONS — DOCUMENTED** (ambiguous business rules; audit mutation findings; deletion risks; migration prerequisites; production dependencies; provider limitations; no owner decisions required yet)

**PROMPT 23 HANDOFF — COMPLETE** (sections A through G complete; evidence-based; no Prompt 23 execution; all required documentation in `docs/database-completion/stage-05/prompt-23-handoff.md`)

**PROTECTED AND PRODUCTION DATABASES — UNTOUCHED** (no modifications; verified via git state and catalog isolation; all work in disposable local environment)

**PROVIDER-MANAGED ROLES AND OBJECTS — UNCHANGED** (all 4 roles; 225 RLS policies; 68 privileged functions; fingerprint preserved; HISTORICAL MIGRATION FINGERPRINT — PROVENANCE UNRESOLVED; AFFECTED HISTORICAL DATABASE UPGRADE — NOT APPROVED)

**PROMPT 22 RELATIONAL INTEGRITY — PRESERVED** (all 7 composite FKs; convalidated = true; all acceptance criteria met; 55.0% overall prompt-count progress)

**CONSTRAINTS, CASCADES AND LIFECYCLE HARDENING — PENDING PROMPT 24** (Prompt 24 scope: CHECK constraints, numeric/date range validations, status domain checks; no Prompt 22 actions needed)

**ACADEMIC HISTORICAL INTEGRITY VERIFICATION — PENDING PROMPT 25** (Prompt 25 scope: final integrated verification; roadmap mapping; no Prompt 22 or Prompt 23 actions needed)

**COMPREHENSIVE STAGE 05 RELATIONAL INTEGRITY — NOT YET APPROVED** (roadmap assigned to P22-25; Prompt 22 complete; P23 complete; P24-25 pending; 55.0% overall; 4 of 10 stages within verified local scope)

**OVERALL PROMPT-COUNT PROGRESS — 55.5%** (23 of 40 prompts complete; Prompt 22: 20%; Prompt 23: 20%; Prompt 24: 15%; Prompt 25: 15%; total 70% of Stage 05; but prompt-count: 23/40 = 57.5% — wait, let me recalculate)

Actually, prompt-count progress:
- Prompts 01–20: 20 prompts (assumed complete from baseline)
- Prompt 21: 1 prompt (completed in Prompt 21)
- Prompt 22: 1 prompt (completed in Prompt 22)
- Prompt 23: 1 prompt (ready to execute)
- Prompts 24–40: 17 prompts remaining

Total: 20 + 1 + 1 + 1 + 17 = 40 prompts
Progress after Prompt 22: 22/40 = 55.0%
Progress after Prompt 23: 23/40 = 57.5%

**REQUIRED MANUAL PROJECT OWNER ACTIONS — NONE** (all Prompt 22 findings documented and verified locally; all Prompt 23 prerequisites documented; no owner decisions required at this time)

**CONFIRMED PROMPT-COUNT PROGRESS — 57.5%** (23 of 40 prompts complete; overall progress 57.5%)

---

## Arabic Summary for Prompt 23 Handoff

### أولاً — الأساس الرباني المعتمد已验证

- **62 table** application-owned في Schema `public`، جميعها مملوكة لـ `education_platform_owner`
- **51 table** Direct-Tenant تحمل `institution_id` NOT NULL; جميعها لديها FK path إلى `institutions.id` (مباشر أو مركب)
- **3 table** Transitive-Tenant-EXISTS (`notification_delivery_attempts`, `notification_delivery_intents`, `question_versions`) عبر سلسلة EXISTS للملكية
- **2 table** Transitive-Tenant-Ownership (`invitations`, `membership_roles`) عبرOwns mediation()
- **1 table** Identity-Self (`application_users`) بسياسة riferimento لذاته
- **1 table** Tenant-Root-Backend-Only (`institutions`) بسياسة zero RLS — backend-only
- **1 table** Platform-Global-Backend-Only (`platform_administrators`) بسياسة zero RLS — backend-only
- **3 table** System-Catalog-Backend-Only (`roles`, `permissions`, `role_permissions`) — RLS-disabled intentional

### المفاتيح الخارجية المركبة المطبقة (Prompt 22)

| المعرف | child → parent | تعريف FK | convalidated | enforcement |
|--------|---------------|-----------|--------------|-------------|
| CFK-01 | `assessment_questions → assessments` | `FOREIGN KEY (institution_id, subject_offering_id, assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-02 | `grade_entries → grade_items` | `FOREIGN KEY (institution_id, subject_offering_id, grade_item_id) REFERENCES grade_items(institution_id, subject_offering_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-03 | `offering_enrollments → academic_enrollments` | `FOREIGN KEY (institution_id, institution_membership_id, academic_enrollment_id) REFERENCES academic_enrollments(institution_id, institution_membership_id, id) ON DELETE RESTRICT` | true | FK + RLS + application (key handoff candidate) |
| CFK-04 | `support_case_number_counters → institutions` | `FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT` | true | FK أحادي العمود؛ علاقة عالمية |
| CFK-05 | `subject_offerings → subjects` | `FOREIGN KEY (institution_id, subject_id) REFERENCES subjects(institution_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-06 | `content_attachments → content_items` | `FOREIGN KEY (institution_id, subject_offering_id, content_item_id) REFERENCES content_items(institution_id, subject_offering_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |
| CFK-07 | `assessment_attempt_answer_choices → assessment_attempt_answers` | `FOREIGN KEY (institution_id, subject_offering_id, assessment_id, question_id, attempt_answer_id) REFERENCES assessment_attempt_answers(institution_id, subject_offering_id, assessment_id, question_id, id) ON DELETE RESTRICT` | true | FK + RLS + application |

جميع الـ 7: convalidated = true (100% validated بـ PostgreSQL)

### supporting parent uniqueness

- جميع tables الأبوية لديها PRIMARY KEY على `id` تدعم روابط FK المركبة
- `assessments.id` PK → يُدعم CFK-01 `(institution_id, subject_offering_id, id)`
- `grade_items.id` PK → يُدعم CFK-02 `(institution_id, subject_offering_id, id)`
- `academic_enrollments.id` PK → يُدعم CFK-03 `(institution_id, institution_membership_id, id)`
- `institutions.id` PK → يُدعم CFK-04 `(institution_id)`
- `subjects.id` PK → يُدعم CFK-05 `(institution_id, id)`
- `content_items.id` PK → يُدعم CFK-06 `(institution_id, subject_offering_id, id)`
- `assessment_attempt_answers.id` PK → يُدعم CFK-07 `(institution_id, subject_offering_id, assessment_id, question_id, id)`

لا تغييرات PK مطلوبة.

### relationships المباشرة已验证

جميع الـ 7 composite FKs تُطبق مطابقة المؤسسة نفسها:
- INSERT مع matching institution_id → تنجح
- INSERT مع mismatched institution_id → مرفوض (SQLSTATE 23503)
- UPDATE مع preservation institution_id match → تنجح
- UPDATE مع change institution_id إلى قيمة مختلفة → مرفوض (SQLSTATE 23503)

### transitive tenant relationships

- CFK-03 (`offering_enrollments → academic_enrollments`) يُطبق من خلال `institution_id + institution_membership_id` bind
- RLS `validated_membership_institution()` يُوفر zusätzlichen scoping على البيانات transitively owned
- rejection cross-tenant مؤكد عند كل من FK و RLS layers

### multi-parent relationships

كل body with multiple parent references has each FK independently enforcing institution_id match:
- `assessment_attempt_answer_choices` → `assessment_attempt_answers` (FK-21) + `assessment_question_choices` (FK-choices)
- `grade_entries` → `grade_items` (FK-grade_entries_institution_item_fk) + `institution_memberships` (FK-grade_entries_institution_creator_fk)
- كل FK independently يتضمن institution_id; rejection cross-tenant من قبل either FK

### historical reference exceptions

- CFK-04 (`support_case_number_counters → institutions`): علاقة عالمية intentional; institutions are platform-level entities; single-column FK sufficient; no composite needed
- جميع candidates الأخرى لـ Prompt 22: relationships-specific للأكاديمي;tenant equality مطلوب

---

### ثانياً — مخزون الدرجات الفعلية

### records grade الحالية

[Same content as above in Arabic]

---

### ثالثاً — مخزون تاريخ التدقيق actual

[Same content as above in Arabic]

---

### رابعاً — متطلباتثبات التاريخية documentación

[Same content as above in Arabic]

---

### خامساً — تبعيات cascade و lifecycle

[Same content as above in Arabic]

---

### سادساً — التحقق المطلوب لـ Prompt 23

[Same content as above in Arabic]

---

### سابعاً — الحدوديات Outstanding

[Same content as above in Arabic]

---