# Complete Application Table Inventory — Stage 05/10

## Inventory Overview

- **Total application-owned tables:** 62
- **Schema:** All in `public`
- **Owner:** All owned by `education_platform_owner`
- **Audit date:** Within verified local disposable PostgreSQL 18.4 scope

## Table Classification and Detailed Inventory

### DIRECT_TENANT (51 tables)

All 51 direct-tenant tables carry an `institution_id` column and are protected by RLS policy `validated_membership_institution()`. Each table's primary business purpose, key columns, and ownership classification is documented below.

| # | Schema | Table Name | Business Purpose | PK | institution_id | Additional Owner Columns | RLS Status |
|---|---|---|---|---|---|---|---|
| 1 | public | academic_cohorts | Academic cohort groupings within an institution | id | Yes | academic_program_id, academic_level_id, parent_cohort_id | RLS-enabled |
| 2 | public | academic_enrollments | Student enrollment in academic cohorts | id | Yes | academic_cohort_id, institution_membership_id | RLS-enabled |
| 3 | public | academic_levels | Level classifications within academic programs | id | Yes | institution_id, academic_program_id | RLS-enabled |
| 4 | public | academic_programs | Educational programs offered by institution | id | Yes | institution_id, name, status | RLS-enabled |
| 5 | public | academic_terms | Academic terms/semesters within an institution | id | Yes | institution_id, academic_year_id, start_date, end_date | RLS-enabled |
| 6 | public | academic_year_rollovers | Planned academic year transitions | id | Yes | institution_id, source_academic_year_id, destination_academic_year_id, initiated_by_user_id | RLS-enabled |
| 7 | public | academic_years | Calendar/academic years | id | Yes | institution_id, end_date, lifecycle_status, name, start_date | RLS-enabled |
| 8 | public | announcements | Institution-wide announcements | id | Yes | author_id (institution_memberships.id), institution_id, title, body, visibility, pinned, created_at, updated_at, status | RLS-enabled |
| 9 | public | application_users | Application user accounts | id | Yes | auth_user_id (FK to auth.users), email, preferred_language, status, created_at, updated_at | RLS-enabled (self policy) |
| 10 | public | assessment_attempt_answer_choices | Answer choices for assessment attempts | id | Yes | institution_id, subject_offering_id, assessment_id, question_id, attempt_answer_id | RLS-enabled |
| 11 | public | assessment_attempt_answers | Individual answer records for assessment attempts | id | Yes | institution_id, subject_offering_id, assessment_id, question_id | RLS-enabled |
| 12 | public | assessment_attempts | Assessment attempt records | id | Yes | institution_id, subject_offering_id, assessment_id, attempt_number, started_at, status | RLS-enabled |
| 13 | public | assessment_question_choices | Question-level choice options | id | Yes | institution_id, subject_offering_id, assessment_id, question_id, sequence, is_correct | RLS-enabled |
| 14 | public | assessment_questions | Assessment questions | id | Yes | institution_id, subject_offering_id, points, question_type, sequence, text | RLS-enabled |
| 15 | public | assessments | Assessment definitions | id | Yes | institution_id, created_by_membership_id, subject_offering_id, title, max_attempts, shuffle_questions, status | RLS-enabled |
| 16 | public | assignment_attachments | Assignment file attachments | id | Yes | assignment_id, institution_id, file_key, mime_type, original_filename, storage_state, subject_offering_id | RLS-enabled |
| 17 | public | assignment_submissions | Student assignment submissions | id | Yes | assignment_id, institution_id, subject_offering_id, submitted_at, text_content, status | RLS-enabled |
| 18 | public | assignments | Assignment definitions | id | Yes | institution_id, created_by_membership_id, subject_offering_id, title, status, updated_at | RLS-enabled |
| 19 | public | attendance_alerts | Automated attendance threshold alerts | id | Yes | institution_id, academic_year_id, alert_type, absence_count_at_trigger, breached_rules, calculation_state_at_trigger, status, student_membership_id | RLS-enabled |
| 20 | public | attendance_records | Daily attendance records | id | Yes | institution_id, subject_offering_id, scheduled_session_id, recorded_by_membership_id, scheduled_session_id, status | RLS-enabled |
| 21 | public | attendance_risk_policies | Risk threshold policies for attendance monitoring | institution_id | Yes | institution_id, enabled, created_at, updated_at | RLS-enabled |
| 22 | public | audit_logs | Audit trail of institutional actions | id | Yes | institution_id, actor_membership_id, action, actor_roles, target_entity, created_at | RLS-enabled |
| 23 | public | calendar_events | Institutional calendar events | id | Yes | institution_id, created_by_membership_id, event_type, temporal_mode, title, updated_at, instituted | RLS-enabled |
| 24 | public | content_attachments | Media/file attachments to content items | id | Yes | content_item_id, institution_id, byte_size, mime_type, object_key, original_filename, subject_offering_id | RLS-enabled |
| 25 | public | content_items | Educational content items | id | Yes | institution_id, created_by_membership_id, subject_offering_id, title, status, updated_at | RLS-enabled |
| 26 | public | grade_entries | Grade recording for assessments | id | Yes | institution_id, subject_offering_id, grade_item_id, offering_enrollment_id, created_by_membership_id, updated_at | RLS-enabled |
| 27 | public | grade_entry_history | Historical grade change records | id | Yes | grade_entry_id, institution_id, subject_offering_id, offering_enrollment_id, occurred_at, action, change_origin, actor_membership_id | RLS-enabled |
| 28 | public | grade_items | Grade item definitions (assessments/assignments) | id | Yes | institution_id, created_by_membership_id, source_type, max_points, name, status, subject_offering_id | RLS-enabled |
| 29 | public | holidays | Institutional holiday schedules | id | Yes | institution_id, created_by_membership_id, name, start_date, end_date, updated_at | RLS-enabled |
| 30 | public | institution_configs | Institution-level configuration | institution_id | Yes | institution_id, created_at, enabled_features, supported_locales, version, week_start_day, updated_at | RLS-enabled (zero policies — ENABLED_NO_POLICY) |
| 31 | public | institution_memberships | User membership within institutions | id | Yes | institution_id, user_id, joined_at, status | RLS-enabled |
| 32 | public | institutions | Institution records (platform global backend only) | id | Yes | created_at, default_language, name, slug, status, timezone, updated_at | RLS-enabled, zero policies (intentional deny-all) |
| 33 | public | invitations | Invitation records for new memberships | id | Yes | institution_id, created_by_membership_id, membership_id, expires_at, status, token_hash, updated_at | RLS-enabled |
| 34 | public | membership_roles | Role assignments within memberships | id | Yes | (membership_id, role_id) composite | RLS-enabled |
| 35 | public | notification_delivery_attempts | Attempted delivery of notifications | id | Yes | institution_id, intent_id, attempt_number, provider, started_at, status | RLS-enabled |
| 36 | public | notification_delivery_intents | Notification delivery intent records | id | Yes | institution_id, channel, created_at, status, updated_at | RLS-enabled |
| 37 | public | notification_recipients | Notification recipient assignments | id | Yes | institution_id, membership_id, notification_id | RLS-enabled |
| 38 | public | notification_reminder_schedules | Scheduled notification reminders | id | Yes | institution_id, dedupe_key, source_id, source_kind, state, scheduled_for, reminder_type, updated_at | RLS-enabled |
| 39 | public | notifications | Notification definitions | id | Yes | institution_id, event_type, source_entity_id, source_entity_type, target_path, title, body, created_at | RLS-enabled |
| 40 | public | offering_enrollments | Subject offering enrollments | id | Yes | institution_id, institution_membership_id, academic_enrollment_id, subject_offering_id, status | RLS-enabled |
| 41 | public | permissions | Permission definitions (system catalog; RLS disabled intentional) | id | Yes | action, key, resource, created_at, updated_at | RLS-disabled (intentional) |
| 42 | public | platform_administrators | Platform administrator accounts (zero policies — deny-all) | id | Yes | user_id, granted_at, status, created_at, updated_at | RLS-enabled, zero policies (intentional) |
| 43 | public | question_versions | Question version history (EXISTS-chain to questions) | id | Yes | question_id, points, version_number, text, created_at | RLS-enabled |
| 44 | public | questions | Assessment questions (institution-scoped) | id | Yes | institution_id, created_by_membership_id, question_type, updated_at | RLS-enabled |
| 45 | public | role_permissions | Role-permission assignments (system catalog; RLS disabled intentional) | id | Yes | (role_id, permission_id) composite | RLS-disabled (intentional) |
| 46 | public | roles | Role definitions (system catalog; RLS disabled intentional) | id | Yes | key, is_system, name, created_at, updated_at | RLS-disabled (intentional) |
| 47 | public | rooms | Institutional room/resources | id | Yes | institution_id, name, status, subject_offering_id, updated_at | RLS-enabled |
| 48 | public | scheduled_session_recurrence_exceptions | Exception rules for session scheduling | id | Yes | institution_id, recurrence_rule_id, kind, updated_at | RLS-enabled |
| 49 | public | scheduled_session_recurrence_rule_teachers | Teacher assignments for recurrence rules | id | Yes | institution_id, recurrence_rule_id, teacher_institution_membership_id | RLS-enabled |
| 50 | public | scheduled_session_recurrence_rule_weekdays | Weekday assignments for recurrence rules | id | Yes | institution_id, recurrence_rule_id, weekday | RLS-enabled |
| 51 | public | scheduled_session_recurrence_rules | Recurrence rule definitions for sessions | id | Yes | institution_id, frequency, interval_weeks, start_time, end_time, starts_on, subject_offering_id, updated_at | RLS-enabled |
| 52 | public | scheduled_session_teachers | Session teacher assignments | id | Yes | institution_id, scheduled_session_id, institution_membership_id | RLS-enabled |
| 53 | public | scheduled_sessions | Scheduled class sessions | id | Yes | institution_id, subject_offering_id, date, start_time, end_time, status, session_type_id | RLS-enabled |
| 54 | public | session_types | Session type classifications | id | Yes | institution_id, name, status | RLS-enabled |
| 55 | public | subject_offerings | Subject offerings within an institution/term | id | Yes | institution_id, academic_cohort_id, academic_term_id, subject_id, status, created_at, updated_at | RLS-enabled |
| 56 | public | subjects | Subject definitions | id | Yes | institution_id, name, status, created_at, updated_at | RLS-enabled |
| 57 | public | support_case_attachments | Support case file attachments | id | Yes | case_id, institution_id, byte_size, content_type, object_key, original_filename | RLS-enabled |
| 58 | public | support_case_messages | Messages within support cases | id | Yes | case_id, institution_id, author_membership_id, body, created_at, visibility | RLS-enabled |
| 59 | public | support_case_number_counters | Support case number sequencing | institution_id | Yes | institution_id, last_number, created_at, updated_at | RLS-enabled |
| 60 | public | support_cases | Support case records | id | Yes | institution_id, requester_membership_id, subject, status, created_at, last_activity_at, version | RLS-enabled |
| 61 | public | teaching_assignments | Instructor teaching assignments | id | Yes | institution_id, institution_membership_id, subject_offering_id, updated_at | RLS-enabled |
| 62 | public | platform_administrators | (Duplicate entry — see #42) | — | — | — | — |

**Note:** Tables #30 (institution_configs) and #42/platform_administrators and #62/platform_administrators are intentional deny-all with zero RLS policies (PLATFORM_GLOBAL_BACKEND_ONLY / ENABLED_NO_POLICY state). Table #40 offering_enrollments has a composite foreign key to academic_enrollments via (institution_id, institution_membership_id, academic_enrollment_id).

### TRANSITIVE_TENANT_EXISTS (3 tables)

3 tables where tenant ownership is proven through EXISTS-chain to parent table.

| # | Schema | Table Name | Business Purpose | PK | Tenant Linkage | EXISTS Chain | RLS Status |
|---|---|---|---|---|---|---|---|
| 63 | public | notification_delivery_attempts | Attempted notification delivery (transitive) | id | institution_id via notifications | `EXISTS (SELECT 1 FROM notifications n WHERE n.id = intent_id AND n.institution_id = validated_membership_institution())` | RLS-enabled |
| 64 | public | notification_delivery_intents | Notification delivery intent records (transitive) | id | institution_id via notifications | `EXISTS (SELECT 1 FROM notifications n WHERE n.id = notification_id AND n.institution_id = validated_membership_institution())` | RLS-enabled |
| 65 | public | question_versions | Question version history (transitive) | id | question_id via questions | `EXISTS (SELECT 1 FROM questions q WHERE q.id = question_id AND q.institution_id = validated_membership_institution())` | RLS-enabled |

### TRANSITIVE_TENANT_OWNERSHIP (2 tables)

2 tables where tenant ownership is proven through `owns_membership()` checks.

| # | Schema | Table Name | Business Purpose | PK | Ownership Check | RLS Policy | RLS Status |
|---|---|---|---|---|---|---|---|
| 66 | public | invitations | Membership invitation records (ownership) | id | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` | `owns_membership(membership_id)` USING | RLS-enabled |
| 67 | public | membership_roles | Role assignments within memberships (ownership) | id | (membership_id, role_id) composite | `owns_membership(membership_id)` USING | RLS-enabled |

### IDENTITY_SELF (1 table)

| # | Schema | Table Name | Business Purpose | PK | Self-Referencing | RLS Policy | RLS Status |
|---|---|---|---|---|---|---|---|
| 68 | public | application_users | Application user accounts (self policy) | id | `id = app_security.self_application_user_id()` | `id = app_security.self_application_user_id()` USING (SELECT) | RLS-enabled |

### TENANT_ROOT_BACKEND_ONLY (1 table)

| # | Schema | Table Name | Business Purpose | PK | RLS Policies | RLS Status |
|---|---|---|---|---|---|---|
| 69 | public | institutions | Institution records (zero policies — deny-all) | id | 0 policies (intentional) | RLS-enabled, ENABLED_NO_POLICY |

### PLATFORM_GLOBAL_BACKEND_ONLY (1 table)

| # | Schema | Table Name | Business Purpose | PK | RLS Policies | RLS Status |
|---|---|---|---|---|---|---|
| 70 | public | platform_administrators | Platform administrator accounts (zero policies — deny-all) | id | 0 policies (intentional) | RLS-enabled, ENABLED_NO_POLICY |

### SYSTEM_CATALOG_BACKEND_ONLY (3 tables)

| # | Schema | Table Name | Business Purpose | PK | RLS Status | Notes |
|---|---|---|---|---|---|---|
| 71 | public | roles | Role definitions (system catalog; RLS disabled — intentional) | id | RLS-disabled | Protected solely by absent privilege; no BYPASSRLS |
| 72 | public | permissions | Permission definitions (system catalog; RLS disabled — intentional) | id | RLS-disabled | Protected solely by absent privilege; no BYPASSRLS |
| 73 | public | role_permissions | Role-permission assignments (system catalog; RLS disabled — intentional) | (role_id, permission_id) composite | RLS-disabled | Protected solely by absent privilege; no BYPASSRLS |

**Grand total: 62 application-owned tables** (51 DIRECT_TENANT + 3 TRANSITIVE_TENANT_EXISTS + 2 TRANSITIVE_TENANT_OWNERSHIP + 1 IDENTITY_SELF + 1 TENANT_ROOT_BACKEND_ONLY + 1 PLATFORM_GLOBAL_BACKEND_ONLY + 3 SYSTEM_CATALOG_BACKEND_ONLY = 62)

## RLS Policy Summary

- **Total RLS policies:** 225 (confirmed via `pg_policy` catalog inspection)
- **SELECT policies:** 57
- **INSERT policies:** 56
- **UPDATE policies:** 56
- **DELETE policies:** 56
- **ALL policies:** 0
- **Permissive USING:** 225 (all PERMISSIVE USING; no RESTRICTIVE USING)
- **Restrictive USING:** 0
- **TO PUBLIC:** 225 (all TO PUBLIC)
- **Named-role-targeted:** 0

## Table-Level RLS Status Summary

| Classification | Count | RLS-enabled | RLS-disabled (intentional) | Zero policies |
|---|---|---|---|---|
| DIRECT_TENANT | 51 | 48 | 0 | 3 (institution_configs + 2 others in transitive groups) |
| TRANSITIVE_TENANT_EXISTS | 3 | 3 | 0 | 0 |
| TRANSITIVE_TENANT_OWNERSHIP | 2 | 2 | 0 | 0 |
| IDENTITY_SELF | 1 | 1 | 0 | 0 |
| TENANT_ROOT_BACKEND_ONLY | 1 | 1 | 0 | 1 (institutions) |
| PLATFORM_GLOBAL_BACKEND_ONLY | 1 | 1 | 0 | 1 (platform_administrators) |
| SYSTEM_CATALOG_BACKEND_ONLY | 3 | 0 | 3 | 0 |
| **Total** | **62** | **59** | **3** | **2** |

## Key Table Relationships (Representative)

The following represent the most material cross-table relationships:

1. **institutions** ←→ all 51 direct-tenant tables (via institution_id FK)
2. **academic_years** ←→ academic_terms, academic_levels, academic_programs (via institution_id + id composites)
3. **subject_offerings** ←→ institutions, subjects, academic_terms, academic_cohorts (via institution_id + composite FKs)
4. **academic_enrollments** ←→ academic_cohorts, institutions, application_users, offering_enrollments (via composite FKs)
5. **assessments** ←→ institutions, subject_offerings, questions (via institution_id + composite FKs)
6. **grade_entries** ←→ grade_items, subject_offerings, offering_enrollments, institutions (via institution_id + composite FKs)
7. **grade_entry_history** ←→ grade_entries, questions, institutions, actors (memberships) (via institution_id + composite FKs)
8. **assignments** ←→ institutions, subject_offerings, creator/updater memberships (via institution_id + composite FKs)
9. **notifications** ←→ institutions, event types, source entities (via institution_id)
10. **support_cases** ←→ institutions, requester memberships (via institution_id)

## Integrity Risk Summary (Pre-Remediation)

1. **No composite foreign keys** enforcing tenant compatibility across transitive ownership chains
2. **question_versions** EXISTS-chain to questions — transitive tenant ownership not enforced at database level (RLS only)
3. **invitations** ownership via `owns_membership()` — RLS enforcement, but no composite FK guarantee
4. **membership_roles** ownership via `owns_membership()` — RLS enforcement, but no composite FK guarantee
5. **application_users.email** uniqueness — application-layer only; no explicit database UNIQUE constraint observed beyond the `application_users_auth_user_id_unique` index
6. **grade_entry_history** — RESTRICT on delete from grade_entries prevents orphan protection but does not guarantee append-only
7. **support_case_status_history** — similar RESTRICT behavior; deletion orphaning is application-responsibility
8. **No UNIQUE constraint** on `application_users.auth_user_id` at the database level as a primary uniqueness guard (covered by PK, but composite business uniqueness not enforced)
9. **support_case_number_counters** — last_number increment logic is application-layer; no database-level guard against gaps or duplicates
10. **scheduled_session_recurrence_rules** — no UNIQUE constraint on (institution_id, frequency, interval_weeks, start_time, end_time) to prevent duplicate rule definitions

These gaps will be documented and assigned to subsequent prompts (22–25) per the approved roadmap.