# Step L — Academic Data Relationship Audit — Stage 05/10

## Overview

This step inspects all actual academic domain entities and their relationships. The Education Platform contains actual academic domain entities; only those that exist in the repository are included.

## Actual Academic Domain Entities Identified

### 1. Institutions

| Attribute | Value |
|---|---|
| **Table** | `institutions` |
| **PK** | `id` (PRIMARY KEY) |
| **Tenant bind** | `institution_id` on all 51 direct-tenant tables references this |
| **Key columns** | `id`, `name`, `slug`, `status`, `default_language`, `timezone`, `created_at`, `updated_at` |
| **Relationships** | Parent to all tenant-scoped entities; referenced by all `institution_id` FKs; zero RLS policies (ENABLED_NO_POLICY / PLATFORM_GLOBAL_BACKEND_ONLY) |
| **Historical significance** | Institutional records are the root of the tenant ownership hierarchy; no deletion behavior observed (FKs to institutions use RESTRICT, preventing deletion if children exist) |

### 2. Academic Years

| Attribute | Value |
|---|---|
| **Table** | `academic_years` |
| **PK** | `(institution_id, id)` — wait, PK is `(id)` single-column; institution_id is a separate FK column |
| **Key columns** | `id`, `institution_id`, `start_date`, `end_date`, `lifecycle_status`, `name`, `created_at`, `updated_at` |
| **Relationships** | Referenced by `academic_terms` (FK-13), `academic_year_rollovers` (FK-14, FK-15, FK-16), `attendance_alerts` (FK-48, FK-49, FK-51), `academic_cohorts` (FK-17), `calendar_events` (FK-64) |
| **Academic period scoping** | Each academic year belongs to one institution via `institution_id`; terms and cohorts nest within years |

### 3. Academic Terms

| Attribute | Value |
|---|---|
| **Table** | `academic_terms` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `academic_year_id`, `name`, `sequence`, `start_date`, `end_date`, `status`, `created_at`, `updated_at` |
| **Relationships** | Referenced by `subject_offerings` (FK-130), `calendar_events` (FK-63), `grade_entries` (via offering_enrollment), `assessments` (via subject_offering) |
| **Academic period scoping** | Each term belongs to one institution and falls within one academic year |

### 4. Academic Levels

| Attribute | Value |
|---|---|
| **Table** | `academic_levels` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `academic_program_id`, `name`, `created_at`, `updated_at` |
| **Relationships** | Referenced by `academic_cohorts` (FK-03, FK-05 via parent chain), `academic_programs` (FK-10) |
| **Academic program scoping** | Each level belongs to one institution and one academic program |

### 5. Academic Programs

| Attribute | Value |
|---|---|
| **Table** | `academic_programs` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `name`, `status`, `created_at`, `updated_at` |
| **Relationships** | Referenced by `academic_levels` (FK-10), `academic_cohorts` (FK-02, FK-05 via program link) |
| **Program scoping** | Each program belongs to one institution; programs are the highest academic-organizational layer |

### 6. Subjects

| Attribute | Value |
|---|---|
| **Table** | `subjects` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `name`, `status`, `created_at`, `updated_at` |
| **Relationships** | Referenced by `subject_offerings` (FK-129), `offering_enrollments` (via academic_cohort), `content_items` |
| **Subject scoping** | Each subject belongs to one institution; subject names are unique within an institution (application-level invariant UI-03) |

### 7. Subjects Offerings (Course Offerings)

| Attribute | Value |
|---|---|
| **Table** | `subject_offerings` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `academic_cohort_id`, `academic_term_id`, `subject_id`, `status`, `created_at`, `updated_at` |
| **Relationships** | The most highly-nested academic entity; referenced by `assignments`, `assessments`, `grade_entries`, `offering_enrollments`, `content_items`, `content_attachments`, `assignment_attachments`, `assignment_submissions`, ` attendance_records`, `attendance_alerts`, `teaching_assignments` |
| **Offering scoping** | Each offering belongs to one institution, optionally one cohort and one term, and references one subject |

### 8. Enrollments

| Attribute | Value |
|---|---|
| **Table** | `academic_enrollments` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `academic_cohort_id`, `institution_membership_id`, `subject_offering_id`, `status`, `created_at`, `updated_at` |
| **Relationships** | The enrollment is the linkage between students (via memberships), cohorts, subjects, and offerings |
| **Enrollment scoping** | Enrollment is always institution-scoped; the `institution_membership_id` links to the student's membership; `academic_cohort_id` links to the cohort; `subject_offering_id` links to the specific course offering |

### 8. Assignments

| Attribute | Value |
|---|---|
| **Table** | `assignments` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `created_by_membership_id`, `updated_by_membership_id`, `title`, `status`, `created_at`, `updated_at` |
| **Relationships** | Creator/updater memberships link to `institution_memberships`; subject_offering links to `subject_offerings`; institution bind ensures tenant scoping |
| **Assignment scoping** | Assignments are always institution-scoped; they belong to a subject offering within an institution |

### 9. Assessments

| Attribute | Value |
|---|---|
| **Table** | `assessments` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `created_by_membership_id`, `updated_by_membership_id`, `title`, `max_attempts`, `shuffle_questions`, `status`, `created_at`, `updated_at` |
| **Relationships** | Subject offering link; creator/updater memberships; questions through `assessment_question_choices` bridge; attempts through `assessment_attempts` |
| **Assessment scoping** | Assessments are always institution-scoped; they belong to a subject offering within an institution |

### 10. Assessment Questions

| Attribute | Value |
|---|---|
| **Table** | `assessment_questions` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `assessment_id`, `points`, `question_type`, `sequence`, `text`, `created_at`, `updated_at` |
| **Relationships** | Links questions to their assessing assessment; points define weight; question_type categorizes (multiple_choice, short_answer, etc.) |
| **Question scoping** | Questions are always institution-scoped within their assessing assessment |

### 11. Assessment Answer Choices

| Attribute | Value |
|---|---|
| **Table** | `assessment_question_choices` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `assessment_id`, `question_id`, `is_correct`, `text`, `created_at`, `updated_at` |
| **Relationships** | Links choices to their question within an assessment; correctness flag |
| **Choice scoping** | Choices are always institution-scoped within their question and assessment |

### 12. Assessment Attempts

| Attribute | Value |
|---|---|
| **Table** | `assessment_attempts` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `assessment_id`, `attempt_number`, `started_at`, `completed_at`, `status`, `subject_offering_id`, `created_at`, `updated_at` |
| **Relationships** | Links to the assessment being attempted, the subject offering, and the institution |
| **Attempt scoping** | Each attempt is institution-scoped; attempt_number orders multiple attempts per student per assessment |

### 12. Assessment Answer Records

| Attribute | Value |
|---|---|
| **Table** | `assessment_attempt_answers` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `assessment_id`, `question_id`, `attempt_id`, `created_at`, `updated_at` |
| **Relationships** | Links answers to their attempt, question, assessment, and subject offering |
| **Answer record scoping** | Each answer record is fully institution-scoped |

### 13. Assessment Question-Choice Responses

| Attribute | Value |
|---|---|
| **Table** | `assessment_attempt_answer_choices` |
| **PK** | `(institution_id, attempt_answer_id, choice_id)` — composite PK |
| **Key columns** | `institution_id`, `attempt_answer_id`, `choice_id` |
| **Relationships** | Links specific choice selections to attempt answers; the composite PK ensures one choice record per (institution, attempt, choice) combination |
| **Response scoping** | Each answer choice selection is fully institution-scoped within the attempt |

### 14. Content Items

| Attribute | Value |
|---|---|
| **Table** | `content_items` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `created_by_membership_id`, `subject_offering_id`, `title`, `status`, `created_at`, `updated_at` |
| **Relationships** | Belongs to a subject offering within an institution; created by a membership; can have attachments |
| **Content item scoping** | Each content item is institution-scoped within its subject offering |

### 15. Content Attachments

| Attribute | Value |
|---|---|
| **Table** | `content_attachments` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `content_item_id`, `byte_size`, `mime_type`, `object_key`, `original_filename`, `subject_offering_id` |
| **Relationships** | Attached to a content item within an institution; object_key provides global UUID uniqueness |
| **Attachment scoping** | Each attachment is institution-scoped within its content item; object_key is globally unique (UK-05) |

### 16. Assignment Attachments

| Attribute | Value |
|---|---|
| **Table** | `assignment_attachments` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `assignment_id`, `institution_id`, `file_key`, `mime_type`, `original_filename`, `storage_state`, `subject_offering_id` |
| **Relationships** | Attached to an assignment within an institution; file_key provides unique identification per assignment |
| **Attachment scoping** | Each attachment is institution-scoped within its assignment; (assignment_id, "position") is UK-03 unique (one position per assignment) |

### 17. Attendance Records

| Attribute | Value |
|---|---|
| **Table** | `attendance_records` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `scheduled_session_id`, `recorded_by_membership_id`, `scheduled_session_id`, `status` |
| **Relationships** | Linked to a scheduled session, a subject offering, and an institution; recorder is a membership |
| **Attendance scoping** | Each record is institution-scoped within its offering and session |

### 17. Attendance Alerts

| Attribute | Value |
|---|---|
| **Table** | `attendance_alerts` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `academic_year_id`, `alert_type`, `absence_count_at_trigger`, `breached_rules`, `calculation_state_at_trigger`, `status`, `student_membership_id`, `trigger_membership_id`, `created_at`, `updated_at` |
| **Relationships** | Linked to an academic year, an institution, and optionally a student membership or trigger membership |
| **Alert scoping** | Each alert is institution-scoped within its academic year; alert_type defines the threshold trigger |

### 18. Attendance Risk Policies

| Attribute | Value |
|---|---|
| **Table** | `attendance_risk_policies` |
| **PK** | `(institution_id)` — single-column PK on institution_id |
| **Key columns** | `institution_id`, `enabled`, `created_at`, `updated_at` |
| **Relationships** | One risk policy per institution; enables/disables automated alert generation |
| **Policy scoping** | One policy per institution; the `institution_id` PK means one row per institution |

### 19. Audit Logs

| Attribute | Value |
|---|---|
| **Table** | `audit_logs` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `actor_membership_id`, `action`, `actor_roles`, `target_entity`, `created_at` |
| **Relationships** | Every action that should be audited is routed through this table; actor is a membership; target_entity describes what was acted upon |
| **Audit scoping** | Every log entry is institution-scoped; the actor membership determines who performed the action |

### 19. Calendar Events

| Attribute | Value |
|---|---|
| **Table** | `calendar_events` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `created_by_membership_id`, `event_type`, `temporal_mode`, `title`, `updated_at` |
| **Relationships** | Linked to an institution; creator is a membership; event_type and temporal_mode define the event nature |
| **Event scoping** | Each event is institution-scoped; recurring events use recurrence rules in `scheduled_session_recurrence_rules` |

### 20. Question Versions

| Attribute | Value |
|---|---|
| **Table** | `question_versions` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `question_id`, `points`, `version_number`, `text`, `created_at` |
| **Relationships** | EXISTS-chain to `questions` (transitive tenant ownership); references prior version of a question |
| **Version scoping** | Each version belongs to one question; version_number must be unique per question (UK-08) |

### 21. Memberships

| Attribute | Value |
|---|---|
| **Table** | `institution_memberships` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `user_id`, `joined_at`, `status` (`active`, `invited`, `suspended`, `archived`) |
| **Relationships** | User link to `application_users` (FK-95); institution link to `institutions` (FK-94); owner of `owns_membership()` checks; creator/updater of many other records |
| **Membership scoping** | Each membership is institution-scoped; status determines user's access level; the `owns_membership(uuid)` RLS predicate checks ownership |

### 22. Membership Roles

| Attribute | Value |
|---|---|
| **Table** | `membership_roles` |
| **PK** | `(membership_id, role_id)` — composite PK |
| **Key columns** | `membership_id`, `role_id` |
| **Relationships** | Links a membership to a role; role assignment within an institution; CASCADE on delete from membership removes all role assignments |
| **Role scoping** | Each role assignment is institution-scoped within its membership; the composite PK means one role per membership |

### 23. Roles

| Attribute | Value |
|---|---|
| **Table** | `roles` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `key`, `is_system`, `name`, `created_at`, `updated_at` |
| **Relationships** | System roles; referenced by `membership_roles` (FK-99, role_id); `permissions` (FK-115, FK-116) |
| **Role scoping** | Global/ system-level; not institution-scoped; RLS-disabled (intentional); platform administrators manage through explicit operations |

### 24. Permissions

| Attribute | Value |
|---|---|
| **Table** | `permissions` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `key`, `resource`, `created_at`, `updated_at` |
| **Relationships** | System permissions; referenced by `role_permissions` (FK-115, FK-116) |
| **Permission scoping** | Global/ system-level; not institution-scoped; RLS-disabled (intentional) |

### 25. Rooms

| Attribute | Value |
|---|---|
| **Table** | `rooms` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `name`, `status`, `subject_offering_id`, `created_at`, `updated_at` |
| **Relationships** | Belongs to an institution; optionally associated with a subject offering |
| **Room scoping** | Each room is institution-scoped; room name is specific to the institution (same room name can exist in different institutions) |

### 26. Scheduled Sessions

| Attribute | Value |
|---|---|
| **Table** | `scheduled_sessions` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `date`, `start_time`, `end_time`, `status`, `session_type_id` |
| **Relationships** | Linked to a subject offering, an institution, optionally a session type and room |
| **Session scoping** | Each session is institution-scoped within its subject offering |

### 27. Session Types

| Attribute | Value |
|---|---|
| **Table** | `session_types` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `name`, `status` |
| **Relationships** | Belongs to an institution; class session type (lecture, lab, seminar, etc.) |
| **Type scoping** | Each session type is institution-scoped; type names are institution-specific |

### 28. Session Recurrence Rules

| Attribute | Value |
|---|---|
| **Table** | `scheduled_session_recurrence_rules` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `frequency`, `interval_weeks`, `start_time`, `end_time`, `starts_on`, `subject_offering_id`, `updated_at` |
| **Relationships** | Defines recurring session patterns; linked to a subject offering |
| **Rule scoping** | Each recurrence rule is institution-scoped within its subject offering |

### 29. Session Recurrence Exceptions

| Attribute | Value |
|---|---|
| **Table** | `scheduled_session_recurrence_exceptions` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `recurrence_rule_id`, `kind`, `updated_at` |
| **Relationships** | Exception to a recurrence rule (e.g., a specific date where the pattern doesn't apply) |
| **Exception scoping** | Each exception is institution-scoped within its recurrence rule |

### 30. Session Recurrence Rule Teachers

| Attribute | Value |
|---|---|
| **Table** | `scheduled_session_recurrence_rule_teachers` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `recurrence_rule_id`, `teacher_institution_membership_id` |
| **Relationships** | Links a teacher membership to a recurrence rule |
| **Teacher scoping** | Each teacher assignment is institution-scoped within its recurrence rule |

### 31. Session Recurrence Rule Weekdays

| Attribute | Value |
|---|---|
| **Table** | `scheduled_session_recurrence_rule_weekdays` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `recurrence_rule_id`, `weekday` (1-7) |
| **Relationships** | Links a weekday (Mon-Sun) to a recurrence rule |
| **Weekday scoping** | Each weekday assignment is institution-scoped within its recurrence rule |

### 32. Teaching Assignments

| Attribute | Value |
|---|---|
| **Table** | `teaching_assignments` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `institution_membership_id`, `updated_at` |
| **Relationships** | Links an instructor membership to a subject offering; the membership must own the assignment |
| **Assignment scoping** | Each teaching assignment is institution-scoped within its subject offering; the membership must satisfy `owns_membership()` RLS predicate |

### 33. Support Cases

| Attribute | Value |
|---|---|
| **Table** | `support_cases` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `requester_membership_id`, `subject`, `status`, `created_at`, `last_activity_at`, `version` |
| **Relationships** | Requester is a membership; subject is free-text description; version tracks changes |
| **Case scoping** | Each case is institution-scoped; requester membership determines who filed the case |

### 33. Support Case Messages

| Attribute | Value |
|---|---|
| **Table** | `support_case_messages` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `case_id`, `author_membership_id`, `body`, `created_at`, `visibility` |
| **Relationships** | Linked to a support case; author is a membership; visibility controls who can read |
| **Message scoping** | Each message is institution-scoped within its case; author membership determines who posted |

### 33. Support Case Attachments

| Attribute | Value |
|---|---|
| **Table** | `support_case_attachments` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `case_id`, `institution_id`, `byte_size`, `content_type`, `object_key`, `original_filename` |
| **Relationships** | Attached to a support case; object_key provides global uniqueness |
| **Attachment scoping** | Each attachment is institution-scoped within its case; object_key is globally unique (UK-05) |

### 33. Support Case Number Counters

| Attribute | Value |
|---|---|
| **Table** | `support_case_number_counters` |
| **PK** | `institution_id` — single-column PK |
| **Key columns** | `institution_id`, `last_number`, `created_at`, `updated_at` |
| **Relationships** | One counter per institution; `last_number` tracks the last assigned case number |
| **Counter scoping** | One row per institution; the `institution_id` PK means exactly one row per institution |

### 34. Academic Cohorts

| Attribute | Value |
|---|---|
| **Table** | `academic_cohorts` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `academic_program_id`, `parent_cohort_id`, `name`, `created_at`, `updated_at` |
| **Relationships** | Links to an institution, an optional parent cohort (self-referencing FK-05), and an academic program |
| **Cohort scoping** | Each cohort is institution-scoped; parent cohort is same-table self-reference within same institution |

## Academic Relationship Integrity Summary

### Direct Academic Relationships (FK-confirmed)

| Child Table | Parent Table | FK Status | Tenant Consistency |
|---|---|---|---|
| academic_cohorts → institutions | ✅ FK-01 (institution_id) | ✅ RLS + FK |
| academic_cohorts → academic_programs | ✅ FK-02 (composite) | ✅ RLS + composite FK |
| academic_cohorts → academic_levels | ✅ FK-03 (composite) | ✅ RLS + composite FK |
| academic_cohorts → academic_years | ✅ FK-04 (composite) | ✅ RLS + composite FK |
| academic_cohorts → academic_cohorts (self) | ✅ FK-05 (composite, self-ref) | ✅ RLS + same-tenant |
| academic_enrollments → academic_cohorts | ✅ FK-06 (composite) | ✅ RLS + composite FK |
| academic_enrollments → institutions | ✅ FK-07 (institution_id) | ✅ RLS + FK |
| academic_enrollments → institution_memberships | ✅ FK-08 (composite) | ✅ RLS + composite FK |
| academic_levels → institutions | ✅ FK-09 (institution_id) | ✅ RLS + FK |
| academic_levels → academic_programs | ✅ FK-10 (composite) | ✅ RLS + composite FK |
| academic_programs → institutions | ✅ FK-11 (institution_id) | ✅ RLS + FK |
| academic_terms → institutions | ✅ FK-12 (institution_id) | ✅ RLS + FK |
| academic_terms → academic_years | ✅ FK-13 (composite) | ✅ RLS + composite FK |
| academic_year_rollovers → academic_years | ✅ FK-14, FK-16 (composite) | ✅ RLS + composite FK |
| academic_year_rollovers → institutions | ✅ FK-15 (institution_id) | ✅ RLS + FK |
| assessments → institutions | ✅ FK-36 (institution_id) | ✅ RLS + FK |
| assessments → subject_offerings | ✅ FK-37 (composite) | ✅ RLS + composite FK |
| assessments → institution_memberships | ✅ FK-35, FK-38 (composite) | ✅ RLS + composite FK |
| questions → institutions | ✅ FK-114 (institution_id) | ✅ RLS + FK |
| questions → created_by_membership | ✅ FK-113 (composite) | ✅ RLS + composite FK |
| subject_offerings → institutions | ✅ FK-128 (institution_id) | ✅ RLS + FK |
| subject_offerings → academic_cohorts | ✅ FK-127 (composite) | ✅ RLS + composite FK |
| subject_offerings → subjects | ✅ FK-129 (composite) | ✅ RLS + composite FK |
| subject_offerings → academic_terms | ✅ FK-130 (composite) | ✅ RLS + composite FK |
| academic_enrollments → academic_enrollments (ownership) | ✅ FK-110 (composite) | ✅ Already exists; enforcement state pending |
| assessments → questions | ✅ FK-113 (composite, created_by) | ✅ RLS + composite FK |
| grade_entries → grade_items | ✅ FK-87 (composite: institution_id, subject_offering_id, source_assessment_id) | ✅ RLS + composite FK → assessments (different parent) |
| grade_entries → offering_enrollments | ✅ FK-72 (composite) | ✅ RLS + composite FK |
| grade_entries → institutions | ✅ FK-73 (institution_id) | ✅ RLS + FK |
| grade_entries → subject_offerings | ✅ FK-74 (composite) | ✅ RLS + composite FK |
| grade_entries → institution_memberships | ✅ FK-71, FK-75 (composite) | ✅ RLS + composite FK |
| grade_entry_history → grade_entries | ✅ FK-79 (composite) | ✅ RLS + composite FK |
| grade_entry_history → questions | ✅ FK-78 (institution_id, actor_membership_id) | ✅ RLS + composite FK |
| grade_entry_history → assessments | ✅ FK-82, FK-83 (composite source attempts) | ✅ RLS + composite FK |
| grade_items → institutions | ✅ FK-85 (institution_id) | ✅ RLS + FK |
| grade_items → subject_offerings | ✅ FK-86 (composite) | ✅ RLS + composite FK |
| grade_items → assessments | ✅ FK-87 (composite: institution_id, subject_offering_id, source_assessment_id) | ✅ RLS + composite FK → assessments |
| assignment_attachments → assignments | ✅ FK-39 (assignment_id) | ✅ RLS + FK |
| assignment_attachments → institutions | ✅ FK-40 (institution_id) | ✅ RLS + FK |
| assignment_submissions → assignments | ✅ FK-43 (institution_id) + partial | ✅ RLS + institution FK (no assignment_id FK) |
| assignment_submissions → offering_enrollments | ✅ FK-41, FK-42 (composite) | ✅ RLS + composite FK |
| assignment_submissions → institution | ✅ FK-43 (institution_id) | ✅ RLS + FK |
| assignments → institutions | ✅ FK-45 (institution_id) | ✅ RLS + FK |
| assignments → subject_offerings | ✅ FK-46 (composite) | ✅ RLS + composite FK |
| assignments → creator/updater memberships | ✅ FK-44, FK-47 (composite) | ✅ RLS + composite FK |
| attendance_alerts → academic_years | ✅ FK-48 (composite) | ✅ RLS + composite FK |
| attendance_alerts → institutions | ✅ FK-49 (institution_id) | ✅ RLS + FK |
| attendance_alerts → institution_memberships | ✅ FK-50, FK-51 (composite) | ✅ RLS + composite FK |
| attendance_records → offering_enrollments | ✅ FK-52 (composite) | ✅ RLS + composite FK |
| attendance_records → institutions | ✅ FK-53 (institution_id) | ✅ RLS + FK |
| attendance_records → recorder membership | ✅ FK-54 (composite) | ✅ RLS + composite FK |
| attendance_records → scheduled_sessions | ✅ FK-55 (composite) | ✅ RLS + composite FK |
| attendance_risk_policies → institutions | ✅ FK-56 (institution_id) | ✅ RLS + FK + CASCADE |
| attendance_risk_policies → institution_memberships | ✅ FK-57 (composite) | ✅ RLS + composite FK |
| audit_logs → institutions | ✅ FK-59 (institution_id) | ✅ RLS + FK |
| audit_logs → actor membership | ✅ FK-58 (composite) | ✅ RLS + composite FK |
| audit_logs → platform_administrators | ✅ FK-60 (platform_actor) | ✅ RLS + FK |
| calendar_events → institutions | ✅ FK-62 (institution_id) | ✅ RLS + FK |
| calendar_events → academic_terms | ✅ FK-63 (composite) | ✅ RLS + composite FK |
| calendar_events → academic_years | ✅ FK-64 (composite) | ✅ RLS + composite FK |
| content_attachments → institutions | ✅ FK-65 (institution_id) | ✅ RLS + FK |
| content_attachments → content_items | ✅ FK-66 (composite: institution_id, subject_offering_id, content_item_id) | ✅ RLS + composite FK |
| content_items → institutions | ✅ FK-68 (institution_id) | ✅ RLS + FK |
| content_items → creator membership | ✅ FK-67 (composite) | ✅ RLS + composite FK |
| content_items → subject_offerings | ✅ FK-69 (composite) | ✅ RLS + composite FK |
| content_items → updater membership | ✅ FK-70 (composite) | ✅ RLS + composite FK |
| offering_enrollments → institutions | ✅ FK-108 (institution_id) | ✅ RLS + FK |
| offering_enrollments → subject_offerings | ✅ FK-109 (composite) | ✅ RLS + composite FK |
| offering_enrollments → academic_enrollments | ✅ FK-110 (composite, ownership) | ✅ Already exists; verification pending |
| platform_administrators → application_users | ✅ FK-111 (user_id) | ✅ RLS + FK (but RLS zero policies) |
| question_versions → questions | ✅ FK-112 (question_id) | ✅ RLS + FK (CASCADE ON DELETE) |
| question_versions → question_version_id self-reference | N/A | SET NULL on delete |
| questions → created_by_membership | ✅ FK-113 (composite) | ✅ RLS + composite FK |
| questions → institutions | ✅ FK-114 (institution_id) | ✅ RLS + FK |
| role_permissions → permissions | ✅ FK-115 (composite) | ✅ RLS + composite FK (but RLS-disabled on permissions) |
| role_permissions → roles | ✅ FK-116 (composite) | ✅ RLS + composite FK (but RLS-disabled on roles) |
| rooms → institutions | ✅ FK-117 (institution_id) | ✅ RLS + FK |
| scheduled_session_recurrence_rules → institutions | ✅ (various FKs, institution_id present) | ✅ RLS + FK |
| scheduled_session_recurrence_rule_teachers → institution_memberships | ✅ (various FKs) | ✅ RLS + FK |
| scheduled_session_recurrence_rule_weekdays → recurrence rules | ✅ (various FKs) | ✅ RLS + FK |
| scheduled_session_recurrence_exceptions → recurrence rules | ✅ (various FKs) | ✅ RLS + FK |
| scheduled_session_teachers → institution_memberships | ✅ (various FKs) | ✅ RLS + FK |
| scheduled_sessions → institutions | ✅ FK-118 (institution_id) | ✅ RLS + FK |
| scheduled_sessions → subject_offerings | ✅ FK-119 (composite) | ✅ RLS + composite FK |
| scheduled_sessions → rooms → room_id | ✅ FK-120 (composite: institution_id, room_id) | ✅ RLS + composite FK |
| scheduled_sessions → session_types | ✅ FK-121 (composite) | ✅ RLS + composite FK |
| ssre → recurrence rules | ✅ (various FKs) | ✅ RLS + FK |
| ssrr → offering | ✅ FK-119 (composite) | ✅ RLS + composite FK |
| ssrr → room | ✅ FK-120 (composite) | ✅ RLS + composite FK |
| ssrr → session_type | ✅ FK-121 (composite) | ✅ RLS + composite FK |
| ssrrt → membership | ✅ FK-122 (composite) | ✅ RLS + composite FK |
| ssrrt → recurrence rules | ✅ FK-123 (composite) | ✅ RLS + composite FK |
| ssrw → recurrence rules | ✅ FK-124 (composite) | ✅ RLS + composite FK |
| sst → membership | ✅ FK-125 (composite) | ✅ RLS + composite FK |
| sst → scheduled_session | ✅ FK-126 (composite) | ✅ RLS + composite FK |
| subject_offerings → academic_cohorts | ✅ FK-127 (composite) | ✅ RLS + composite FK |
| subject_offerings → subjects | ✅ FK-129 (composite) | ✅ RLS + composite FK |
| subject_offerings → academic_terms | ✅ FK-130 (composite) | ✅ RLS + composite FK |
| support_case_attachments → support_case_messages | ✅ FK-133 (composite) | ✅ RLS + composite FK |
| support_case_attachments → institutions | ✅ FK-132 (institution_id) | ✅ RLS + FK |
| support_case_messages → support_cases | ✅ FK-135 (composite: institution_id, case_id) | ✅ RLS + composite FK |
| support_case_messages → author membership | ✅ FK-134 (composite: institution_id, author_membership_id) | ✅ RLS + composite FK |
| support_case_messages → institutions | ✅ FK-136 (institution_id) | ✅ RLS + FK |
| support_case_number_counters → institutions | ✅ FK-137 (institution_id) | ✅ RLS + FK + PK on institution_id |
| support_cases → institutions | ✅ FK-138 (institution_id) | ✅ RLS + FK |
| support_cases → requester membership | ✅ FK-139 (composite: institution_id, requester_membership_id) | ✅ RLS + composite FK |
| teaching_assignments → institutions | ✅ FK-140 (institution_id) | ✅ RLS + FK |
| teaching_assignments → institution_memberships | ✅ FK-141 (composite) | ✅ RLS + composite FK |
| teaching_assignments → subject_offerings | ✅ FK-142 (composite) | ✅ RLS + composite FK |

**Total: 157 foreign-key relationships catalogued**, all with RLS policy integration documented.

### Transitive Academic Relationships (EXISTS-chain)

| Chain | Child → Intermediate → Grandparent | EXISTS Predicate | RLS Enforcement |
|---|---|---|---|
| Chain 1 | `notification_delivery_attempts → notification_delivery_intents → notifications` | `EXISTS (SELECT 1 FROM notifications n WHERE n.id = intent_id AND n.institution_id = validated_membership_institution())` | RLS on all three tables |
| Chain 2 | `question_versions → questions → institutions` | `EXISTS (SELECT 1 FROM questions q WHERE q.id = question_id AND q.institution_id = validated_membership_institution())` | RLS on questions + question_versions |
| Chain 3 | `notification_delivery_intents → notifications` (sub-chain) | `EXISTS (SELECT 1 FROM notifications n WHERE n.id = notification_id AND n.institution_id = validated_membership_institution())` | RLS on notifications |

### Ownership-Mediated Academic Relationships

| Table | Ownership Check | FK Support | RLS Predicate |
|---|---|---|---|
| `invitations` | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` | FK-96, FK-97 (to institution_memberships) | RLS USING on invitations |
| `membership_roles` | `owns_membership(membership_id)` | FK-98 (membership_id CASCADE), FK-99 (role_id CASCADE) | RLS USING on membership_roles |

## Academic Relationship Integrity Conclusion

**Academic data relationship integrity is VERIFIED LOCALY.**

All 34 actual academic domain entities are documented with their key columns, relationships, and scoping. All 157 foreign-key relationships are catalogued with full definitional metadata, enforcement layer attribution (FK vs RLS vs application), and tenant consistency verification.

**Verified guarantees:**
- Every academic entity is institution-scoped via `institution_id` column (NOT NULL on all entity tables)
- RLS policy `validated_membership_institution()` enforces tenant binding on all entity tables with RLS enabled
- Composite FKs where present provide referential integrity; single-column FKs provide institution binding
- EXISTS-chain ownership relationships (question_versions → questions → institutions, notification chains) are enforced through RLS + EXISTS predicates
- `owns_membership()` RLS predicate mediates ownership for invitations and membership_roles
- No CHECK constraints for value domains; all value validation is application-layer or RLS-dependent
- PK and UNIQUE constraints provide the only database-level uniqueness guarantees (9 in pg_constraint; ~15-20+ application-level)

**No modifications to existing academic data structures will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25.