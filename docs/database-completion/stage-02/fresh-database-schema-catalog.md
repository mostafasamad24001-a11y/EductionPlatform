# Fresh Database Schema Catalog — Prompt 07/40

**Target:** `campus_db_fresh_prompt07_20261126`  
**Server:** local PostgreSQL 16.9, `127.0.0.1:55432`  
**Catalog read:** read-only transactions against `public`, `app_security`, `auth`, and `drizzle`  
**Result:** migrations created all 62 application tables, required constraints, indexes, functions, triggers, and RLS structures. Following separately authorized reconciliation, a new fresh target confirmed all 60 Drizzle tables and 569 Drizzle columns match the source declaration; the two SQL-owned tables add the expected 27 columns. No table or column mismatch remains.

## Object counts

Historical counts below are observations from the prior discovery audit. Current expected counts are supported by the checked-in migrations and declared SQL-owned exceptions. For Drizzle table/column counts, the comparison used the live schema package's 60 `pgTable` definitions and actual PostgreSQL `information_schema` results.

| Object category | Historical | Current source expectation | Fresh actual | Result |
|---|---:|---:|---:|---|
| Application tables | 62 | 60 Drizzle + 2 SQL-owned | 62 | PASS |
| Columns | 596 | 569 Drizzle + 27 SQL-owned = 596 | 596 | PASS |
| Primary keys | 62 | 62 | 62 | PASS |
| Foreign keys | 157 | 157 | 157 | PASS |
| Unique constraints | 9 | 9 | 9 | PASS |
| CHECK constraints | 165 | 165 | 165 | PASS; all validated |
| Indexes | 246 | 246 | 246 | PASS; all valid and ready |
| Unique indexes | 176 | 176 | 176 | PASS |
| RLS-enabled tables | 59 | 59 | 59 | PASS; none FORCE RLS |
| RLS policies | 225 | 225 | 225 | PASS |
| Functions | 16 | 16 | 16 | PASS |
| Triggers | 2 | 2 | 2 | PASS |
| Public enum types | 1 | 1 | 1 | PASS |

Counts exclude `auth.users` and `drizzle.__drizzle_migrations` from the 62 application-domain tables. The two SQL-owned tables account for 27 columns; the extra 596th public application column is not a SQL-owned-table column.

## Table and column inventory

Each line is a public application table, its actual column count, and actual columns in physical order. The SQL-owned classification follows the current ownership registry and migration definitions.

| Table | Columns | Actual column names |
|---|---:|---|
| `academic_cohorts` | 11 | `id, institution_id, academic_year_id, academic_program_id, academic_level_id, parent_cohort_id, name, capacity, status, created_at, updated_at` |
| `academic_enrollments` | 7 | `id, institution_id, institution_membership_id, academic_cohort_id, status, created_at, updated_at` |
| `academic_levels` | 9 | `id, institution_id, academic_program_id, sequence, name, description, status, created_at, updated_at` |
| `academic_programs` | 8 | `id, institution_id, code, name, description, status, created_at, updated_at` |
| `academic_terms` | 10 | `id, institution_id, academic_year_id, sequence, name, start_date, end_date, status, created_at, updated_at` |
| `academic_year_rollovers` | 11 | `id, institution_id, source_academic_year_id, destination_academic_year_id, status, initiated_by_user_id, started_at, completed_at, summary, error, created_at` |
| `academic_years` | 9 | `id, institution_id, name, start_date, end_date, status, created_at, updated_at, lifecycle_status` |
| `announcements` | 11 | `id, institution_id, author_id, title, body, status, visibility, pinned, published_at, created_at, updated_at` |
| `application_users` | 12 | `id, auth_user_id, email, display_name, first_name, last_name, phone, avatar_url, preferred_language, status, created_at, updated_at` |
| `assessment_attempt_answer_choices` | 7 | `institution_id, subject_offering_id, assessment_id, question_id, attempt_answer_id, choice_id, created_at` |
| `assessment_attempt_answers` | 9 | `id, institution_id, subject_offering_id, assessment_id, attempt_id, question_id, boolean_answer, created_at, updated_at` |
| `assessment_attempts` | 15 | `id, institution_id, subject_offering_id, assessment_id, offering_enrollment_id, attempt_number, status, started_at, expires_at, submitted_at, question_order, score, max_score, created_at, updated_at` |
| `assessment_question_choices` | 10 | `id, institution_id, subject_offering_id, assessment_id, question_id, text, sequence, is_correct, created_at, updated_at` |
| `assessment_questions` | 12 | `id, institution_id, subject_offering_id, assessment_id, question_type, text, points, sequence, correct_boolean, created_at, updated_at, question_version_id` |
| `assessments` | 16 | `id, institution_id, subject_offering_id, title, instructions, status, opens_at, due_at, closes_at, time_limit_minutes, max_attempts, shuffle_questions, created_by_membership_id, updated_by_membership_id, created_at, updated_at` |
| `assignment_attachments` | 7 | `id, assignment_id, file_key, institution_id, position, created_at, updated_at` |
| `assignment_submissions` | 9 | `id, institution_id, subject_offering_id, assignment_id, offering_enrollment_id, text_content, submitted_at, created_at, updated_at` |
| `assignments` | 13 | `id, institution_id, subject_offering_id, title, instructions, status, opens_at, due_at, closes_at, created_by_membership_id, updated_by_membership_id, created_at, updated_at` |
| `attendance_alerts` — SQL-owned | 20 | `id, institution_id, student_membership_id, alert_type, status, risk_state_at_trigger, breached_rules, attendance_rate_at_trigger, absence_count_at_trigger, countable_sessions_at_trigger, calculation_state_at_trigger, policy_attendance_rate_threshold, policy_absence_count_threshold, academic_year_id, trigger_membership_id, opened_at, resolved_at, resolution_reason, created_at, updated_at` |
| `attendance_records` | 9 | `id, institution_id, subject_offering_id, scheduled_session_id, offering_enrollment_id, status, recorded_by_membership_id, created_at, updated_at` |
| `attendance_risk_policies` — SQL-owned | 7 | `institution_id, enabled, attendance_rate_threshold, absence_count_threshold, updated_by_membership_id, created_at, updated_at` |
| `audit_logs` | 12 | `id, institution_id, actor_membership_id, actor_display_name, actor_roles, action, target_entity, target_entity_id, target_label, metadata, created_at, actor_platform_administrator_id` |
| `calendar_events` | 16 | `id, institution_id, title, description, location, event_type, temporal_mode, all_day_start_date, all_day_end_date, starts_at, ends_at, academic_year_id, term_id, created_by_membership_id, created_at, updated_at` |
| `content_attachments` | 12 | `id, institution_id, subject_offering_id, content_item_id, object_key, original_filename, mime_type, byte_size, storage_state, upload_expires_at, created_at, updated_at` |
| `content_items` | 12 | `id, institution_id, subject_offering_id, title, description, content_type, external_url, status, created_by_membership_id, updated_by_membership_id, created_at, updated_at` |
| `grade_entries` | 12 | `id, institution_id, subject_offering_id, grade_item_id, offering_enrollment_id, points, source_attempt_id, created_by_membership_id, updated_by_membership_id, created_at, updated_at, feedback` |
| `grade_entry_history` | 14 | `id, institution_id, subject_offering_id, grade_item_id, offering_enrollment_id, grade_entry_id, action, change_origin, points_before, points_after, source_attempt_id_before, source_attempt_id_after, actor_membership_id, occurred_at` |
| `grade_items` | 12 | `id, institution_id, subject_offering_id, name, source_type, source_assessment_id, max_points, status, created_by_membership_id, updated_by_membership_id, created_at, updated_at` |
| `holidays` | 12 | `id, institution_id, name, description, category, start_date, end_date, academic_year_id, term_id, created_by_membership_id, created_at, updated_at` |
| `institution_configs` | 16 | `institution_id, version, summary, default_academic_year_id, supported_locales, week_start_day, primary_color, secondary_color, enabled_features, support_email, support_url, created_at, updated_at, logo_object_key, logo_content_type, logo_byte_size` |
| `institution_memberships` | 8 | `id, user_id, institution_id, status, joined_at, left_at, created_at, updated_at` |
| `institutions` | 8 | `id, name, slug, status, default_language, timezone, created_at, updated_at` |
| `invitations` | 10 | `id, membership_id, token_hash, status, expires_at, consumed_at, consumed_by_auth_user_id, created_by_membership_id, created_at, updated_at` |
| `membership_roles` | 2 | `membership_id, role_id` |
| `notification_delivery_attempts` | 11 | `id, intent_id, attempt_number, provider, status, provider_message_id, error_code, retryable, started_at, completed_at, reconciled_at` |
| `notification_delivery_intents` | 10 | `id, notification_id, channel, status, last_error_code, created_at, updated_at, next_attempt_at, lease_token, lease_until` |
| `notification_recipients` | 6 | `id, institution_id, notification_id, membership_id, read_at, created_at` |
| `notification_reminder_schedules` | 16 | `id, institution_id, reminder_type, source_kind, source_id, source_fingerprint, scheduled_for, state, dedupe_key, lease_token, lease_until, processed_at, cancelled_at, cancellation_reason, created_at, updated_at` |
| `notifications` | 10 | `id, institution_id, event_type, title, body, target_path, actor_membership_id, source_entity_type, source_entity_id, created_at` |
| `offering_enrollments` | 8 | `id, institution_id, academic_enrollment_id, institution_membership_id, subject_offering_id, status, created_at, updated_at` |
| `permissions` | 7 | `id, key, resource, action, description, created_at, updated_at` |
| `platform_administrators` | 7 | `id, user_id, status, granted_at, revoked_at, created_at, updated_at` |
| `question_versions` | 8 | `id, question_id, version_number, question_type, text, points, correct_boolean, created_at` |
| `questions` | 6 | `id, institution_id, question_type, created_by_membership_id, created_at, updated_at` |
| `role_permissions` | 2 | `role_id, permission_id` |
| `roles` | 7 | `id, key, name, description, is_system, created_at, updated_at` |
| `rooms` | 9 | `id, institution_id, name, code, building, floor, status, created_at, updated_at` |
| `scheduled_session_recurrence_exceptions` | 7 | `id, institution_id, recurrence_rule_id, recurrence_occurrence_date, kind, created_at, updated_at` |
| `scheduled_session_recurrence_rule_teachers` | 5 | `id, institution_id, recurrence_rule_id, institution_membership_id, created_at` |
| `scheduled_session_recurrence_rule_weekdays` | 5 | `id, institution_id, recurrence_rule_id, weekday, created_at` |
| `scheduled_session_recurrence_rules` | 18 | `id, institution_id, subject_offering_id, idempotency_key, frequency, interval_weeks, starts_on, ends_on, occurrence_count, start_time, end_time, location, notes, generated_occurrence_count, generated_at, created_at, room_id, session_type_id` |
| `scheduled_session_teachers` | 5 | `id, institution_id, scheduled_session_id, institution_membership_id, created_at` |
| `scheduled_sessions` | 15 | `id, institution_id, subject_offering_id, date, start_time, end_time, location, notes, status, created_at, updated_at, recurrence_rule_id, recurrence_occurrence_date, room_id, session_type_id` |
| `session_types` | 7 | `id, institution_id, name, code, status, created_at, updated_at` |
| `subject_offerings` | 8 | `id, institution_id, subject_id, academic_term_id, academic_cohort_id, status, created_at, updated_at` |
| `subjects` | 8 | `id, institution_id, code, name, description, status, created_at, updated_at` |
| `support_case_attachments` | 8 | `id, institution_id, message_id, object_key, original_filename, content_type, byte_size, created_at` |
| `support_case_messages` | 7 | `id, institution_id, case_id, author_membership_id, visibility, body, created_at` |
| `support_case_number_counters` | 3 | `institution_id, last_number, created_at` |
| `support_case_status_history` | 7 | `id, institution_id, case_id, from_status, to_status, actor_membership_id, occurred_at` |
| `support_cases` | 12 | `id, institution_id, requester_membership_id, case_number, subject, status, version, resolved_at, closed_at, last_activity_at, created_at, updated_at` |
| `teaching_assignments` | 6 | `id, institution_id, institution_membership_id, subject_offering_id, created_at, updated_at` |

## SQL-owned attendance tables

Both documented exceptions remain SQL-owned; neither was added to Drizzle.

| Table | Structure | Constraints and indexes | RLS |
|---|---|---|---|
| `attendance_alerts` | 20 columns listed above | 1 PK, 4 FKs, 9 CHECKs; 3 indexes including the partial unique open-episode index | Enabled, not forced; 4 tenant policies |
| `attendance_risk_policies` | 7 columns listed above | 1 PK, 2 FKs, 2 CHECKs; indexes include PK backing index | Enabled, not forced; 4 tenant policies |

## Constraints, indexes, and policies

- The catalog contains 62 primary keys, 157 foreign keys, 9 explicit unique constraints, and 165 CHECK constraints. Every constraint was validated.
- There are 246 indexes; all report `indisvalid=true` and `indisready=true`. 176 are unique indexes (including indexes backing primary/unique constraints).
- RLS is enabled on 59 public application tables; `relforcerowsecurity` is false on all of them. There are 225 live policies: 57 SELECT, 56 INSERT, 56 UPDATE, and 56 DELETE. All apply to `PUBLIC` in the fresh catalog.
- The zero-policy RLS-enabled tables are `institutions` and `platform_administrators`; the three global reference tables without RLS are `permissions`, `role_permissions`, and `roles`. This records actual table identities rather than repeating the historical summary's broader “two platform-related tables” label.
- Policy objects are present structurally. These catalog reads do not prove restricted-role behavior or RLS in ordinary API requests.

## Functions, triggers, types, and extensions

- 16 application functions: 15 in `app_security` and `public.audit_logs_append_only_fn`. All are owned by the local migration role `runner`.
- Four `app_security` functions are `SECURITY DEFINER`: `ensure_default_year_is_current`, `owns_membership`, `self_application_user_id`, and `validated_membership_institution`. Each has the pinned `search_path=pg_catalog, pg_temp`. The other helper functions and the public audit function are invoker-security functions. Catalog ACLs show the expected `PUBLIC EXECUTE` helper grants.
- Two enabled triggers: `audit_logs_append_only_trigger` (`BEFORE UPDATE OR DELETE` on `audit_logs`) and `institution_configs_default_year_current` (`BEFORE UPDATE OF default_academic_year_id` on `institution_configs`).
- The single public enum is `academic_year_lifecycle_status`. The only installed extension is PostgreSQL's `plpgsql`; `gen_random_uuid()` is available as a PostgreSQL 16 built-in and `pgcrypto` was not installed.
- The bootstrap-created `auth.users` table is outside the 62 application-table count. It had zero rows before seeding and eight synthetic local auth users after the demo seed.

## DB-SCHEMA-002 — locally reconciled

Migration `0036_prompt1_question_bank.sql` adds nullable `assessment_questions.question_version_id uuid`, a foreign key to `question_versions(id)` with `ON DELETE SET NULL`, and `assessment_questions_question_version_id_idx`. Following separate user authorization, `packages/database/src/schema/assessment-questions.ts` now declares the nullable field, delete action, and index. A new fresh target (`campus_db_prompt07_reconcile_20261126c`) was compared against all Drizzle table declarations: 60 tables and 569 columns matched exactly, with no missing or extra tables/columns after accounting for the two intentional SQL-owned attendance tables.

The assessment-question repository now returns the persisted `question_version_id` column rather than aliasing the assessment question ID under that name. A database integration test verified persistence and `ON DELETE SET NULL`. This resolves DB-SCHEMA-002 locally; production schema compatibility remains NOT VERIFIED.

## Fingerprint and reproduction notes

- Schema-only dump command: `pg_dump --schema-only --no-owner --no-privileges --no-comments` against this local target.
- Captured dump: 6,761 lines; SHA-256 `8af3448991dba8623cb518ddfd11b60a5cd450a7e5ae75d859eef6c8a47bc96e`. The dump was stored only as a temporary verification artifact; reproduce it using the instructions in [`fresh-database-reproduction.md`](fresh-database-reproduction.md).
- Pre/post canonical migration source inventory: 84 files (47 SQL migrations, 35 snapshots, journal, and alias file); raw-tree SHA-256 `e3aabc20989c973f72c123fd5590eef1f68822aa4992f1b92e5a6b2a33e051c4`; runner SQL-tree SHA-256 `7973caa5bc92396cf3c0eac536307533f6d4957f3fe64934dafd2c2282d5940c`. The pre/post inventory was identical.
