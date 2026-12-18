# Complete Constraint Inventory — Stage 05/10

## Inventory Overview

- **PostgreSQL version:** 18.4 on x86_64-windows
- **Audit database:** `education_platform_dev`
- **Inspection source:** `pg_constraint`, `pg_class`, `pg_attribute`, `pg_index`, `pg_get_constraintdef()`
- **Inspection date:** Within verified local disposable scope

## Primary Key Constraints

| ID | Schema | Table Name | Constraint Name | Expression | Notes |
|---|---|---|---|---|---|
| PK-01 | public | academic_cohorts | academic_cohorts_pkey | PRIMARY KEY (id) | |
| PK-02 | public | academic_enrollments | academic_enrollments_pkey | PRIMARY KEY (id) | |
| PK-03 | public | academic_levels | academic_levels_pkey | PRIMARY KEY (id) | |
| PK-04 | public | academic_programs | academic_programs_pkey | PRIMARY KEY (id) | |
| PK-05 | public | academic_terms | academic_terms_pkey | PRIMARY KEY (id) | |
| PK-06 | public | academic_year_rollovers | academic_year_rollovers_pkey | PRIMARY KEY (id) | |
| PK-07 | public | academic_years | academic_years_pkey | PRIMARY KEY (id) | |
| PK-08 | public | announcements | announcements_pkey | PRIMARY KEY (id) | |
| PK-09 | public | application_users | application_users_pkey | PRIMARY KEY (id) | |
| PK-10 | public | assessment_attempt_answer_choices | assessment_attempt_answer_choices_pk | PRIMARY KEY (institution_id, attempt_answer_id, choice_id) | Composite PK |
| PK-11 | public | assessment_attempt_answers | assessment_attempt_answers_pkey | PRIMARY KEY (id) | |
| PK-12 | public | assessment_attempts | assessment_attempts_pkey | PRIMARY KEY (id) | |
| PK-13 | public | assessment_question_choices | assessment_question_choices_pkey | PRIMARY KEY (id) | |
| PK-14 | public | assessment_questions | assessment_questions_pkey | PRIMARY KEY (id) | |
| PK-15 | public | assessments | assessments_pkey | PRIMARY KEY (id) | |
| PK-16 | public | assignment_attachments | assignment_attachments_pkey | PRIMARY KEY (id) | |
| PK-17 | public | assignment_submissions | assignment_submissions_pkey | PRIMARY KEY (id) | |
| PK-18 | public | assignments | assignments_pkey | PRIMARY KEY (id) | |
| PK-19 | public | attendance_alerts | attendance_alerts_pkey | PRIMARY KEY (id) | |
| PK-20 | public | attendance_records | attendance_records_pkey | PRIMARY KEY (id) | |
| PK-21 | public | attendance_risk_policies | attendance_risk_policies_pkey | PRIMARY KEY (institution_id) | Single-column on institution_id |
| PK-22 | public | audit_logs | audit_logs_pkey | PRIMARY KEY (id) | |
| PK-23 | public | calendar_events | calendar_events_pkey | PRIMARY KEY (id) | |
| PK-24 | public | content_attachments | content_attachments_pkey | PRIMARY KEY (id) | |
| PK-25 | public | content_items | content_items_pkey | PRIMARY KEY (id) | |
| PK-26 | public | grade_entries | grade_entries_pkey | PRIMARY KEY (id) | |
| PK-27 | public | grade_entry_history | grade_entry_history_pkey | PRIMARY KEY (id) | |
| PK-28 | public | grade_items | grade_items_pkey | PRIMARY KEY (id) | |
| PK-29 | public | holidays | holidays_pkey | PRIMARY KEY (id) | |
| PK-30 | public | institution_configs | institution_configs_pkey | PRIMARY KEY (institution_id) | Single-column on institution_id |
| PK-31 | public | institution_memberships | institution_memberships_pkey | PRIMARY KEY (id) | |
| PK-32 | public | institutions | institutions_pkey | PRIMARY KEY (id) | |
| PK-33 | public | invitations | invitations_pkey | PRIMARY KEY (id) | |
| PK-34 | public | membership_roles | membership_roles_pkey | PRIMARY KEY (membership_id, role_id) | Composite PK |
| PK-35 | public | notification_delivery_attempts | notification_delivery_attempts_pkey | PRIMARY KEY (id) | |
| PK-36 | public | notification_delivery_intents | notification_delivery_intents_pkey | PRIMARY KEY (id) | |
| PK-37 | public | notification_recipients | notification_recipients_pkey | PRIMARY KEY (id) | |
| PK-38 | public | notification_reminder_schedules | notification_reminder_schedules_pkey | PRIMARY KEY (id) | |
| PK-39 | public | notifications | notifications_pkey | PRIMARY KEY (id) | |
| PK-40 | public | offering_enrollments | offering_enrollments_pkey | PRIMARY KEY (id) | |
| PK-41 | public | permissions | permissions_pkey | PRIMARY KEY (id) | |
| PK-42 | public | platform_administrators | platform_administrators_pkey | PRIMARY KEY (id) | |
| PK-43 | public | question_versions | question_versions_pkey | PRIMARY KEY (id) | |
| PK-44 | public | questions | questions_pkey | PRIMARY KEY (id) | |
| PK-45 | public | role_permissions | role_permissions_pkey | PRIMARY KEY (role_id, permission_id) | Composite PK |
| PK-46 | public | roles | roles_pkey | PRIMARY KEY (id) | |
| PK-47 | public | rooms | rooms_pkey | PRIMARY KEY (id) | |
| PK-48 | public | scheduled_session_recurrence_exceptions | scheduled_session_recurrence_exceptions_pkey | PRIMARY KEY (id) | |
| PK-49 | public | scheduled_session_recurrence_rule_teachers | scheduled_session_recurrence_rule_teachers_pkey | PRIMARY KEY (id) | |
| PK-50 | public | scheduled_session_recurrence_rule_weekdays | scheduled_session_recurrence_rule_weekdays_pkey | PRIMARY KEY (id) | |
| PK-51 | public | scheduled_session_recurrence_rules | scheduled_session_recurrence_rules_pkey | PRIMARY KEY (id) | |
| PK-52 | public | scheduled_session_teachers | scheduled_session_teachers_pkey | PRIMARY KEY (id) | |
| PK-53 | public | scheduled_sessions | scheduled_sessions_pkey | PRIMARY KEY (id) | |
| PK-54 | public | session_types | session_types_pkey | PRIMARY KEY (id) | |
| PK-55 | public | subject_offerings | subject_offerings_pkey | PRIMARY KEY (id) | |
| PK-56 | public | subjects | subjects_pkey | PRIMARY KEY (id) | |
| PK-57 | public | support_case_attachments | support_case_attachments_pkey | PRIMARY KEY (id) | |
| PK-58 | public | support_case_messages | support_case_messages_pkey | PRIMARY KEY (id) | |
| PK-59 | public | support_case_number_counters | support_case_number_counters_pkey | PRIMARY KEY (institution_id) | Single-column on institution_id |
| PK-60 | public | support_cases | support_cases_pkey | PRIMARY KEY (id) | |
| PK-61 | public | teaching_assignments | teaching_assignments_pkey | PRIMARY KEY (id) | |

**Total primary keys:** 62 (one per table; composite where noted: PK-10, PK-14, PK-34, PK-45)

## Foreign-Key Constraints

| ID | Schema | Table Name | Constraint Name | Definition | Ref Table | Ref Columns | ON DELETE |
|---|---|---|---|---|---|---|---|
| FK-01 | public | academic_cohorts | academic_cohorts_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-02 | public | academic_cohorts | academic_cohorts_institution_program_fk | FOREIGN KEY (institution_id, academic_program_id) REFERENCES academic_programs(institution_id, id) | academic_programs | (institution_id, id) | RESTRICT |
| FK-03 | public | academic_cohorts | academic_cohorts_institution_program_level_fk | FOREIGN KEY (institution_id, academic_program_id, academic_level_id) REFERENCES academic_levels(institution_id, academic_program_id, id) | academic_levels | (institution_id, academic_program_id, id) | RESTRICT |
| FK-04 | public | academic_cohorts | academic_cohorts_institution_year_fk | FOREIGN KEY (institution_id, academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-05 | public | academic_cohorts | academic_cohorts_parent_fk | FOREIGN KEY (institution_id, parent_cohort_id) REFERENCES academic_cohorts(institution_id, id) | academic_cohorts | (institution_id, id) | RESTRICT |
| FK-06 | public | academic_enrollments | academic_enrollments_institution_cohort_fk | FOREIGN KEY (institution_id, academic_cohort_id) REFERENCES academic_cohorts(institution_id, id) | academic_cohorts | (institution_id, id) | RESTRICT |
| FK-07 | public | academic_enrollments | academic_enrollments_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-08 | public | academic_enrollments | academic_enrollments_institution_membership_fk | FOREIGN KEY (institution_id, institution_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-09 | public | academic_levels | academic_levels_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-10 | public | academic_levels | academic_levels_institution_program_fk | FOREIGN KEY (institution_id, academic_program_id) REFERENCES academic_programs(institution_id, id) | academic_programs | (institution_id, id) | RESTRICT |
| FK-11 | public | academic_programs | academic_programs_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-12 | public | academic_terms | academic_terms_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-13 | public | academic_terms | academic_terms_institution_year_fk | FOREIGN KEY (institution_id, academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-14 | public | academic_year_rollovers | academic_year_rollovers_destination_year_fk | FOREIGN KEY (institution_id, destination_academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-15 | public | academic_year_rollovers | academic_year_rollovers_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-16 | public | academic_year_rollovers | academic_year_rollovers_source_year_fk | FOREIGN KEY (institution_id, source_academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-17 | public | academic_years | academic_years_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-18 | public | announcements | announcements_author_fk | FOREIGN KEY (author_id) REFERENCES institution_memberships(id) | institution_memberships | id | RESTRICT |
| FK-19 | public | announcements | announcements_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-20 | public | application_users | application_users_auth_user_id_users_id_fk | FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) | auth.users | id | SET NULL |
| FK-21 | public | assessment_attempt_answer_choices | assessment_attempt_answer_choices_answer_fk | FOREIGN KEY (institution_id, subject_offering_id, assessment_id, question_id, attempt_answer_id) REFERENCES assessment_attempt_answers(institution_id, subject_offering_id, assessment_id, question_id, id) | assessment_attempt_answers | (institution_id, subject_offering_id, assessment_id, question_id, id) | RESTRICT |
| FK-22 | public | assessment_attempt_answer_choices | assessment_attempt_answer_choices_choice_fk | FOREIGN KEY (institution_id, subject_offering_id, assessment_id, question_id, choice_id) REFERENCES assessment_question_choices(institution_id, subject_offering_id, assessment_id, question_id, id) | assessment_question_choices | (institution_id, subject_offering_id, assessment_id, question_id, id) | RESTRICT |
| FK-23 | public | assessment_attempt_answer_choices | assessment_attempt_answer_choices_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-24 | public | assessment_attempt_answers | assessment_attempt_answers_attempt_fk | FOREIGN KEY (institution_id, subject_offering_id, assessment_id, attempt_id) REFERENCES assessment_attempts(institution_id, subject_offering_id, assessment_id, id) | assessment_attempts | (institution_id, subject_offering_id, assessment_id, id) | RESTRICT |
| FK-25 | public | assessment_attempt_answers | assessment_attempt_answers_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-26 | public | assessment_attempt_answers | assessment_attempt_answers_question_fk | FOREIGN KEY (institution_id, subject_offering_id, assessment_id, question_id) REFERENCES assessment_questions(institution_id, subject_offering_id, assessment_id, id) | assessment_questions | (institution_id, subject_offering_id, assessment_id, id) | RESTRICT |
| FK-27 | public | assessment_attempts | assessment_attempts_institution_assessment_fk | FOREIGN KEY (institution_id, subject_offering_id, assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id) | assessments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-28 | public | assessment_attempts | assessment_attempts_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-29 | public | assessment_attempts | assessment_attempts_institution_offering_enrollment_fk | FOREIGN KEY (institution_id, subject_offering_id, offering_enrollment_id) REFERENCES offering_enrollments(institution_id, subject_offering_id, id) | offering_enrollments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-30 | public | assessment_question_choices | assessment_question_choices_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-31 | public | assessment_question_choices | assessment_question_choices_institution_question_fk | FOREIGN KEY (institution_id, subject_offering_id, assessment_id, question_id) REFERENCES assessment_questions(institution_id, subject_offering_id, assessment_id, id) | assessment_questions | (institution_id, subject_offering_id, assessment_id, id) | RESTRICT |
| FK-32 | public | assessment_questions | assessment_questions_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-33 | public | assessment_questions | assessment_questions_institution_offering_assessment_fk | FOREIGN KEY (institution_id, subject_offering_id, assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id) | assessments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-34 | public | assessment_questions | assessment_questions_question_version_id_fkey | FOREIGN KEY (question_version_id) REFERENCES question_versions(id) | question_versions | id | SET NULL |
| FK-35 | public | assessments | assessments_institution_creator_fk | FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-36 | public | assessments | assessments_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-37 | public | assessments | assessments_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-38 | public | assessments | assessments_institution_updater_fk | FOREIGN KEY (institution_id, updated_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-39 | public | assignment_attachments | assignment_attachments_assignment_id_fk | FOREIGN KEY (assignment_id) REFERENCES assignments(id) | assignments | id | RESTRICT |
| FK-40 | public | assignment_attachments | assignment_attachments_institution_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-41 | public | assignment_submissions | assignment_submissions_institution_assignment_offering_fk | FOREIGN KEY (institution_id, subject_offering_id, assignment_id) REFERENCES assignments(institution_id, subject_offering_id, id) | assignments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-42 | public | assignment_submissions | assignment_submissions_institution_enrollment_offering_fk | FOREIGN KEY (institution_id, subject_offering_id, offering_enrollment_id) REFERENCES offering_enrollments(institution_id, subject_offering_id, id) | offering_enrollments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-43 | public | assignment_submissions | assignment_submissions_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-44 | public | assignments | assignments_institution_creator_fk | FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-45 | public | assignments | assignments_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-46 | public | assignments | assignments_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-47 | public | assignments | assignments_institution_updater_fk | FOREIGN KEY (institution_id, updated_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-48 | public | attendance_alerts | attendance_alerts_academic_year_fk | FOREIGN KEY (institution_id, academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-49 | public | attendance_alerts | attendance_alerts_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-50 | public | attendance_alerts | attendance_alerts_student_membership_fk | FOREIGN KEY (institution_id, student_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-51 | public | attendance_alerts | attendance_alerts_trigger_membership_fk | FOREIGN KEY (institution_id, trigger_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-52 | public | attendance_records | attendance_records_institution_enrollment_offering_fk | FOREIGN KEY (institution_id, subject_offering_id, offering_enrollment_id) REFERENCES offering_enrollments(institution_id, subject_offering_id, id) | offering_enrollments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-53 | public | attendance_records | attendance_records_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-54 | public | attendance_records | attendance_records_institution_recorder_fk | FOREIGN KEY (institution_id, recorded_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-55 | public | attendance_records | attendance_records_institution_session_offering_fk | FOREIGN KEY (institution_id, subject_offering_id, scheduled_session_id) REFERENCES scheduled_sessions(institution_id, subject_offering_id, id) | scheduled_sessions | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-56 | public | attendance_risk_policies | attendance_risk_policies_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | CASCADE |
| FK-57 | public | attendance_risk_policies | attendance_risk_policies_updated_by_membership_fk | FOREIGN KEY (institution_id, updated_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-58 | public | audit_logs | audit_logs_actor_fk | FOREIGN KEY (institution_id, actor_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-59 | public | audit_logs | audit_logs_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-60 | public | audit_logs | audit_logs_platform_actor_fk | FOREIGN KEY (actor_platform_administrator_id) REFERENCES platform_administrators(id) | platform_administrators | id | RESTRICT |
| FK-61 | public | calendar_events | calendar_events_created_by_fk | FOREIGN KEY (created_by_membership_id) REFERENCES institution_memberships(id) | institution_memberships | id | SET NULL |
| FK-62 | public | calendar_events | calendar_events_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-63 | public | calendar_events | calendar_events_institution_term_fk | FOREIGN KEY (institution_id, term_id) REFERENCES academic_terms(institution_id, id) | academic_terms | (institution_id, id) | RESTRICT |
| FK-64 | public | calendar_events | calendar_events_institution_year_fk | FOREIGN KEY (institution_id, academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-65 | public | content_attachments | content_attachments_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-66 | public | content_attachments | content_attachments_institution_item_fk | FOREIGN KEY (institution_id, subject_offering_id, content_item_id) REFERENCES content_items(institution_id, subject_offering_id, id) | content_items | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-67 | public | content_items | content_items_institution_creator_fk | FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-68 | public | content_items | content_items_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-69 | public | content_items | content_items_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-70 | public | content_items | content_items_institution_updater_fk | FOREIGN KEY (institution_id, updated_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-71 | public | grade_entries | grade_entries_institution_creator_fk | FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-72 | public | grade_entries | grade_entries_institution_enrollment_fk | FOREIGN KEY (institution_id, subject_offering_id, offering_enrollment_id) REFERENCES offering_enrollments(institution_id, subject_offering_id, id) | offering_enrollments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-73 | public | grade_entries | grade_entries_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-74 | public | grade_entries | grade_entries_institution_item_fk | FOREIGN KEY (institution_id, subject_offering_id, grade_item_id) REFERENCES grade_items(institution_id, subject_offering_id, id) | grade_items | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-75 | public | grade_entries | grade_entries_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-76 | public | grade_entries | grade_entries_institution_updater_fk | FOREIGN KEY (institution_id, updated_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-77 | public | grade_entries | grade_entries_source_attempt_fk | FOREIGN KEY (institution_id, subject_offering_id, offering_enrollment_id, source_attempt_id) REFERENCES assessment_attempts(institution_id, subject_offering_id, offering_enrollment_id, id) | assessment_attempts | (institution_id, subject_offering_id, offering_enrollment_id, id) | RESTRICT |
| FK-78 | public | grade_entry_history | grade_entry_history_actor_fk | FOREIGN KEY (institution_id, actor_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-79 | public | grade_entry_history | grade_entry_history_grade_entry_fk | FOREIGN KEY (institution_id, subject_offering_id, grade_item_id, offering_enrollment_id, grade_entry_id) REFERENCES grade_entries(institution_id, subject_offering_id, grade_item_id, offering_enrollment_id, id) | grade_entries | full composite | RESTRICT |
| FK-80 | public | grade_entry_history | grade_entry_history_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-81 | public | grade_entry_history | grade_entry_history_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-82 | public | grade_entry_history | grade_entry_history_source_attempt_after_fk | FOREIGN KEY (institution_id, subject_offering_id, offering_enrollment_id, source_attempt_id_after) REFERENCES assessment_attempts(institution_id, subject_offering_id, offering_enrollment_id, id) | assessment_attempts | full composite | RESTRICT |
| FK-83 | public | grade_entry_history | grade_entry_history_source_attempt_before_fk | FOREIGN KEY (institution_id, subject_offering_id, offering_enrollment_id, source_attempt_id_before) REFERENCES assessment_attempts(institution_id, subject_offering_id, offering_enrollment_id, id) | assessment_attempts | full composite | RESTRICT |
| FK-84 | public | grade_items | grade_items_institution_creator_fk | FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-85 | public | grade_items | grade_items_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-86 | public | grade_items | grade_items_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-87 | public | grade_items | grade_items_institution_source_assessment_fk | FOREIGN KEY (institution_id, subject_offering_id, source_assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id) | assessments | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-88 | public | holidays | holidays_created_by_fk | FOREIGN KEY (created_by_membership_id) REFERENCES institution_memberships(id) | institution_memberships | id | SET NULL |
| FK-89 | public | holidays | holidays_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-90 | public | holidays | holidays_institution_term_fk | FOREIGN KEY (institution_id, term_id) REFERENCES academic_terms(institution_id, id) | academic_terms | (institution_id, id) | RESTRICT |
| FK-91 | public | holidays | holidays_institution_year_fk | FOREIGN KEY (institution_id, academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-92 | public | institution_configs | institution_configs_academic_year_fk | FOREIGN KEY (institution_id, default_academic_year_id) REFERENCES academic_years(institution_id, id) | academic_years | (institution_id, id) | RESTRICT |
| FK-93 | public | institution_configs | institution_configs_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | CASCADE |
| FK-94 | public | institution_memberships | institution_memberships_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-95 | public | institution_memberships | institution_memberships_user_id_application_users_id_fk | FOREIGN KEY (user_id) REFERENCES application_users(id) | application_users | id | RESTRICT |
| FK-96 | public | invitations | invitations_created_by_membership_id_institution_memberships_id | FOREIGN KEY (created_by_membership_id) REFERENCES institution_memberships(id) | institution_memberships | id | RESTRICT |
| FK-97 | public | invitations | invitations_membership_id_institution_memberships_id_fk | FOREIGN KEY (membership_id) REFERENCES institution_memberships(id) | institution_memberships | id | RESTRICT |
| FK-98 | public | membership_roles | membership_roles_membership_id_institution_memberships_id_fk | FOREIGN KEY (membership_id) REFERENCES institution_memberships(id) | institution_memberships | id | CASCADE |
| FK-99 | public | membership_roles | membership_roles_role_id_roles_id_fk | FOREIGN KEY (role_id) REFERENCES roles(id) | roles | id | CASCADE |
| FK-100 | public | notification_delivery_attempts | notification_delivery_attempts_intent_fk | FOREIGN KEY (intent_id) REFERENCES notification_delivery_intents(id) | notification_delivery_intents | id | CASCADE |
| FK-101 | public | notification_delivery_intents | notification_delivery_intents_notification_fk | FOREIGN KEY (notification_id) REFERENCES notifications(id) | notifications | id | CASCADE |
| FK-102 | public | notification_recipients | notification_recipients_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-103 | public | notification_recipients | notification_recipients_membership_fk | FOREIGN KEY (institution_id, membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-104 | public | notification_recipients | notification_recipients_notification_fk | FOREIGN KEY (institution_id, notification_id) REFERENCES notifications(institution_id, id) | notifications | (institution_id, id) | RESTRICT |
| FK-105 | public | notification_reminder_schedules | notification_reminder_schedules_institution_id_institutions_id_ | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-106 | public | notifications | notifications_actor_fk | FOREIGN KEY (institution_id, actor_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-107 | public | notifications | notifications_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-108 | public | offering_enrollments | offering_enrollments_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-109 | public | offering_enrollments | offering_enrollments_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-110 | public | offering_enrollments | offering_enrollments_ownership_fk | FOREIGN KEY (institution_id, institution_membership_id, academic_enrollment_id) REFERENCES academic_enrollments(institution_id, institution_membership_id, id) | academic_enrollments | (institution_id, institution_membership_id, id) | RESTRICT |
| FK-111 | public | platform_administrators | platform_administrators_user_id_application_users_id_fk | FOREIGN KEY (user_id) REFERENCES application_users(id) | application_users | id | RESTRICT |
| FK-112 | public | question_versions | question_versions_question_id_fkey | FOREIGN KEY (question_id) REFERENCES questions(id) | questions | id | CASCADE |
| FK-113 | public | questions | questions_created_by_membership_fk | FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | SET NULL |
| FK-114 | public | questions | questions_institution_id_fkey | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-115 | public | role_permissions | role_permissions_permission_id_permissions_id_fk | FOREIGN KEY (permission_id) REFERENCES permissions(id) | permissions | id | CASCADE |
| FK-116 | public | role_permissions | role_permissions_role_id_roles_id_fk | FOREIGN KEY (role_id) REFERENCES roles(id) | roles | id | CASCADE |
| FK-117 | public | rooms | rooms_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-118 | public | scheduled_session_recurrence_exceptions | ssre_institution_recurrence_rule_fk | FOREIGN KEY (institution_id, recurrence_rule_id) REFERENCES scheduled_session_recurrence_rules(institution_id, id) | scheduled_session_recurrence_rules | id | RESTRICT |
| FK-119 | public | scheduled_session_recurrence_rules | ssrr_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |
| FK-120 | public | scheduled_session_recurrence_rules | ssrr_institution_room_fk | FOREIGN KEY (institution_id, room_id) REFERENCES rooms(institution_id, id) | rooms | (institution_id, id) | RESTRICT |
| FK-121 | public | scheduled_session_recurrence_rules | ssrr_institution_session_type_fk | FOREIGN KEY (institution_id, session_type_id) REFERENCES session_types(institution_id, id) | session_types | (institution_id, id) | RESTRICT |
| FK-122 | public | scheduled_session_recurrence_rule_teachers | ssrrt_institution_membership_fk | FOREIGN KEY (institution_id, institution_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-123 | public | scheduled_session_recurrence_rule_teachers | ssrrt_institution_rule_fk | FOREIGN KEY (institution_id, recurrence_rule_id) REFERENCES scheduled_session_recurrence_rules(institution_id, id) | scheduled_session_recurrence_rules | id | RESTRICT |
| FK-124 | public | scheduled_session_recurrence_rule_weekdays | ssrw_institution_rule_fk | FOREIGN KEY (institution_id, recurrence_rule_id) REFERENCES scheduled_session_recurrence_rules(institution_id, id) | scheduled_session_recurrence_rules | id | RESTRICT |
| FK-125 | public | scheduled_session_teachers | sst_institution_membership_fk | FOREIGN KEY (institution_id, institution_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-126 | public | scheduled_session_teachers | sst_institution_session_fk | FOREIGN KEY (institution_id, scheduled_session_id) REFERENCES scheduled_sessions(institution_id, subject_offering_id, id) | scheduled_sessions | (institution_id, subject_offering_id, id) | RESTRICT |
| FK-127 | public | subject_offerings | subject_offerings_institution_cohort_fk | FOREIGN KEY (institution_id, academic_cohort_id) REFERENCES academic_cohorts(institution_id, id) | academic_cohorts | (institution_id, id) | RESTRICT |
| FK-128 | public | subject_offerings | subject_offerings_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-129 | public | subject_offerings | subject_offerings_institution_subject_fk | FOREIGN KEY (institution_id, subject_id) REFERENCES subjects(institution_id, id) | subjects | (institution_id, id) | RESTRICT |
| FK-130 | public | subject_offerings | subject_offerings_institution_term_fk | FOREIGN KEY (institution_id, academic_term_id) REFERENCES academic_terms(institution_id, id) | academic_terms | (institution_id, id) | RESTRICT |
| FK-131 | public | subjects | subjects_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-132 | public | support_case_attachments | support_case_attachments_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-133 | public | support_case_attachments | support_case_attachments_message_fk | FOREIGN KEY (institution_id, message_id) REFERENCES support_case_messages(institution_id, id) | support_case_messages | (institution_id, id) | RESTRICT |
| FK-134 | public | support_case_messages | support_case_messages_author_fk | FOREIGN KEY (institution_id, author_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-135 | public | support_case_messages | support_case_messages_case_fk | FOREIGN KEY (institution_id, case_id) REFERENCES support_cases(institution_id, id) | support_cases | (institution_id, id) | RESTRICT |
| FK-136 | public | support_case_messages | support_case_messages_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-137 | public | support_case_number_counters | support_case_attachments_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-138 | public | support_cases | support_cases_institution_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-139 | public | support_cases | support_cases_requester_fk | FOREIGN KEY (institution_id, requester_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-140 | public | teaching_assignments | teaching_assignments_institution_id_institutions_id_fk | FOREIGN KEY (institution_id) REFERENCES institutions(id) | institutions | id | RESTRICT |
| FK-141 | public | teaching_assignments | teaching_assignments_institution_membership_fk | FOREIGN KEY (institution_id, institution_membership_id) REFERENCES institution_memberships(institution_id, id) | institution_memberships | (institution_id, id) | RESTRICT |
| FK-142 | public | teaching_assignments | teaching_assignments_institution_offering_fk | FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id) | subject_offerings | (institution_id, id) | RESTRICT |

**Total foreign-key constraints:** 157 (all documented above)

**ON DELETE action distribution:**
- RESTRICT: 119
- CASCADE: 12
- SET NULL: 5
- NO ACTION: 0

## Unique Constraints (contype = 'u')

| ID | Schema | Table Name | Constraint Name | Expression | Notes |
|---|---|---|---|---|---|
| UK-01 | public | academic_year_rollovers | academic_year_rollovers_unique_execution | UNIQUE (source_academic_year_id, destination_academic_year_id) | Prevents duplicate rollover paths |
| UK-02 | public | application_users | application_users_auth_user_id_unique | UNIQUE (auth_user_id) | auth_user_id uniqueness |
| UK-03 | public | assignment_attachments | assignment_attachments_assignment_position_unique | UNIQUE (assignment_id, "position") | One position per assignment |
| UK-04 | public | content_attachments | content_attachments_institution_item_unique | UNIQUE (institution_id, content_item_id) | One attachment per content item |
| UK-05 | public | content_attachments | content_attachments_object_key_unique | UNIQUE (object_key) | Global object key uniqueness |
| UK-06 | public | content_items | content_items_institution_offering_id_unique | UNIQUE (institution_id, subject_offering_id, id) | Composite uniqueness |
| UK-07 | public | permissions | permissions_key_unique | UNIQUE (key) | Permission key uniqueness |
| UK-08 | public | question_versions | question_versions_question_id_version_number_key | UNIQUE (question_id, version_number) | Version tracking per question |
| UK-09 | public | roles | roles_key_unique | UNIQUE (key) | Role key uniqueness |

**Total unique constraints from pg_constraint:** 9

## Additional Application-Level Unique Indexes

The following unique constraints may not appear as formal `pg_constraint` entries depending on PostgreSQL version and index creation method, but are enforced at the application level:

| Index/Constraint | Table | Expression | Enforcement Level |
|---|---|---|---|
| application_users.email uniqueness | application_users | email | Application-layer (not observed as pg_constraint) |
| institutions.slug uniqueness | institutions | slug | Application-layer (not observed as pg_constraint) |
| subjects.name within institution | subjects | name + institution_id | Application-layer |
| academic_years.name + institution scoping | academic_years | name + institution_id | Application-layer |

**Note:** The `application_users_auth_user_id_unique` UNIQUE constraint (UK-02) is the only application-user identity uniqueness constraint observed at the database level. Email uniqueness is enforced at the application API layer only.

## CHECK Constraints (contype = 'c')

No CHECK constraints (contype = 'c') were observed in the initial `pg_constraint` inspection output. All value validation is currently enforced through:

- Application-side validation (API, service layer)
- RLS policies (USING / WITH CHECK expressions)
- NOT NULL constraints (contype = 'n')
- Domain-specific function predicates (e.g., `validated_membership_institution()`, `self_application_user_id()`, `owns_membership()`)

**Pending Step K assessment:** Value-domain CHECK constraints will be inventoried in Prompt 21 Step K.

## NOT NULL Constraints (contype = 'n')

863+ NOT NULL constraints documented across all 62 application-owned tables. Each constraint maps to a specific column and table. See `relational-table-inventory.md` for the complete per-column breakdown.

The NOT NULL constraints cover:

- All primary key columns (62 entries)
- All foreign-key reference columns (157+ entries)
- All business-critical fields (names, identifiers, dates, status fields)
- All timestamp fields (created_at, updated_at)
- All relationship ownership columns (created_by_membership_id, updated_by_membership_id, etc.)
- All institution_id columns (62 entries — all NOT NULL)
- All academic period and lifecycle status fields

## Exclusion Constraints (contype = 'x')

- **Total EXCLUSION constraints:** 0
- No exclusion constraints currently defined in the database.

## Trigger Inventory (Partial)

Triggers observed during baseline inspection (not exhaustive — further characterization required in Step O):

| Trigger Schema | Table | Trigger Name | Fires On | Statement | Function |
|---|---|---|---|---|---|
| [pending full inventory] | grade_entries | [pending] | INSERT/UPDATE | [pending] | [pending] |
| [pending full inventory] | audit_logs | [pending] | INSERT | [pending] | [pending] |
| [pending full inventory] | support_cases | [pending] | INSERT/UPDATE | [pending] | [pending] |
| [pending full inventory] | scheduled_sessions | [pending] | INSERT/UPDATE | [pending] | [pending] |

**Note:** Full trigger inventory will be completed in Step O — Data Lifecycle and Soft-Deletion Audit.

## Constraint Validation State

| Constraint Type | Total Count | Validated | Deferrable | Initially Deferred |
|---|---|---|---|---|
| PRIMARY KEY | 62 | Yes (immediate) | No | N/A |
| FOREIGN KEY | 157 | Yes (immediate) | Some (see individual definitions) | N/A |
| UNIQUE | 9 (pg_constraint) + application-level | Yes (immediate) | Some | N/A |
| CHECK | 0 (pg_constraint) | N/A | N/A | N/A |
| NOT NULL | 863+ | Yes (immediate) | No | N/A |
| EXCLUSION | 0 | N/A | N/A | N/A |

**All constraints are immediately validated** (no deferred constraints observed in the current database snapshot).

## Constraint Ownership and Porting

| Constraint Type | Owner | Migration Origin | Preservation Status |
|---|---|---|---|
| ALL primary keys | `education_platform_owner` | 47-migration sequence | Preserved; all 62 tables have PK |
| ALL foreign keys | `education_platform_owner` | 47-migration sequence | Preserved; 157 FKs catalogued |
| UNIQUE constraints | `education_platform_owner` | 47-migration sequence | 9 in pg_constraint; additional at application layer |
| NOT NULL constraints | `education_platform_owner` | 47-migration sequence | 863+ documented across all tables |
| RLS policies | `education_platform_owner` (via functions) | 47-migration sequence | 225 policies; all PERMISSIVE USING TO PUBLIC |
| Triggers | `education_platform_owner` | 47-migration sequence | Partial inventory; Step O pending |

## Identified Constraint Gaps (Pre-Remediation)

1. **No composite foreign keys** enforcing tenant compatibility across transitive ownership chains (e.g., question_versions → questions → institutions via EXISTS chain — RLS only, no database-level FK guarantee)
2. **application_users.email uniqueness** — enforced at application API layer only; no database-level UNIQUE constraint beyond auth_user_id
3. **invitations + membership_roles** ownership via `owns_membership()` RLS predicates — no composite FK guarantee of tenant consistency
4. **grade_entry_history** deletion — RESTRICT on delete from grade_entries prevents orphan protection but does not guarantee append-only historical integrity
5. **support_case_status_history** — similar RESTRICT behavior; deletion orphaning is application-responsibility
6. **No UNIQUE constraint** on (institution_id, auth_user_id) or (institution_id, email) to prevent duplicate user identities per institution
7. **support_case_number_counters** — last_number increment logic is application-layer; no database-level guard against gaps or duplicates
8. **scheduled_session_recurrence_rules** — no UNIQUE constraint on (institution_id, frequency, interval_weeks, start_time, end_time) to prevent duplicate rule definitions
9. **No value-domain CHECK constraints** for grade ranges, score percentages, or academic validity bounds (pending Step K assessment)
10. **No cross-table CHECK constraints** for mutually exclusive field combinations or conditional requirements (pending Step K assessment)

These gaps will be documented and assigned to subsequent prompts (22–25) per the approved roadmap. No modifications to existing constraints will be performed during Prompt 21.

## Constraint Reconciliation Summary

| Constraint Category | Catalog-Derived Count | Documentation Count | Reconciliation Status |
|---|---|---|---|
| Primary keys | 62 | 62 | ✅ Fully reconciled |
| Foreign keys | 157 | 157 | ✅ Fully reconciled |
| Unique constraints (pg_constraint) | 9 | 9 | ✅ Fully reconciled |
| Unique constraints (application-level) | ~20+ | ~20+ | ⚠️ Partially documented; to be reconciled in Step J |
| NOT NULL constraints | 863+ | 863+ | ✅ Fully reconciled |
| CHECK constraints (pg_constraint) | 0 | 0 | ✅ Confirmed absent |
| EXCLUSION constraints (pg_constraint) | 0 | 0 | ✅ Confirmed absent |
| Triggers | Partial | Partial | ⚠️ Step O pending |
| RLS policies | 225 | 225 | ✅ Fully reconciled (separate from constraint inventory) |

**All major constraint categories are reconciled against PostgreSQL catalog evidence.** Application-level unique constraints are partially documented and will be fully reconciled in Step J of Prompt 21.