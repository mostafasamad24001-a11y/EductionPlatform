CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text,
	"location" varchar(255),
	"event_type" text DEFAULT 'general' NOT NULL,
	"temporal_mode" text NOT NULL,
	"all_day_start_date" date,
	"all_day_end_date" date,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"academic_year_id" uuid,
	"term_id" uuid,
	"created_by_membership_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_events_event_type_check" CHECK ("calendar_events"."event_type" IN ('general', 'academic', 'exam', 'deadline', 'meeting', 'activity')),
	CONSTRAINT "calendar_events_temporal_mode_check" CHECK ("calendar_events"."temporal_mode" IN ('all_day', 'timed')),
	CONSTRAINT "calendar_events_temporal_fields_check" CHECK (("calendar_events"."temporal_mode" = 'all_day' AND "calendar_events"."all_day_start_date" IS NOT NULL AND "calendar_events"."all_day_end_date" IS NOT NULL AND "calendar_events"."starts_at" IS NULL AND "calendar_events"."ends_at" IS NULL) OR ("calendar_events"."temporal_mode" = 'timed' AND "calendar_events"."all_day_start_date" IS NULL AND "calendar_events"."all_day_end_date" IS NULL AND "calendar_events"."starts_at" IS NOT NULL AND "calendar_events"."ends_at" IS NOT NULL)),
	CONSTRAINT "calendar_events_all_day_range_check" CHECK ("calendar_events"."temporal_mode" <> 'all_day' OR "calendar_events"."all_day_start_date" <= "calendar_events"."all_day_end_date"),
	CONSTRAINT "calendar_events_timed_range_check" CHECK ("calendar_events"."temporal_mode" <> 'timed' OR "calendar_events"."starts_at" < "calendar_events"."ends_at"),
	CONSTRAINT "calendar_events_term_requires_year_check" CHECK ("calendar_events"."term_id" IS NULL OR "calendar_events"."academic_year_id" IS NOT NULL),
	CONSTRAINT "calendar_events_title_length_check" CHECK (char_length("calendar_events"."title") BETWEEN 1 AND 255),
	CONSTRAINT "calendar_events_description_length_check" CHECK ("calendar_events"."description" IS NULL OR char_length("calendar_events"."description") <= 4000),
	CONSTRAINT "calendar_events_location_length_check" CHECK ("calendar_events"."location" IS NULL OR char_length("calendar_events"."location") <= 255)
);
--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_action_check";--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_target_entity_check";--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_institution_year_fk" FOREIGN KEY ("institution_id","academic_year_id") REFERENCES "public"."academic_years"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_institution_term_fk" FOREIGN KEY ("institution_id","term_id") REFERENCES "public"."academic_terms"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_created_by_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."institution_memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_events_institution_id_unique" ON "calendar_events" USING btree ("institution_id","id");--> statement-breakpoint
CREATE INDEX "calendar_events_institution_all_day_start_idx" ON "calendar_events" USING btree ("institution_id","all_day_start_date");--> statement-breakpoint
CREATE INDEX "calendar_events_institution_starts_at_idx" ON "calendar_events" USING btree ("institution_id","starts_at");--> statement-breakpoint
CREATE INDEX "calendar_events_institution_year_idx" ON "calendar_events" USING btree ("institution_id","academic_year_id");--> statement-breakpoint
CREATE INDEX "calendar_events_institution_type_idx" ON "calendar_events" USING btree ("institution_id","event_type");--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_action_check" CHECK ("audit_logs"."action" IN ('announcement.create', 'announcement.update', 'announcement.publish', 'announcement.archive', 'announcement.delete', 'assessment.create', 'assessment.update', 'assessment.delete', 'assessment_question.create', 'assessment_question.update', 'assessment_question.delete', 'assessment_question.reorder', 'assessment_choice.create', 'assessment_choice.update', 'assessment_choice.delete', 'assessment_attempt.start', 'assessment_attempt.save_answers', 'assessment_attempt.submit', 'assignment.create', 'assignment.update', 'assignment.delete', 'assignment.submit', 'attendance.record', 'content_item.create', 'content_item.update', 'content_item.publish', 'content_item.archive', 'content_attachment.create', 'content_attachment.confirm', 'grade_item.create', 'grade_item.update', 'grade_item.delete', 'grade_item.sync', 'grade_entry.save', 'grade_entry.update', 'academic_year.create', 'academic_year.update', 'academic_year.delete', 'academic_term.create', 'academic_term.update', 'academic_term.delete', 'academic_program.create', 'academic_program.update', 'academic_program.delete', 'academic_level.create', 'academic_level.update', 'academic_level.delete', 'academic_cohort.create', 'academic_cohort.update', 'academic_cohort.delete', 'academic_enrollment.create', 'academic_enrollment.update', 'academic_enrollment.delete', 'subject.create', 'subject.update', 'subject.delete', 'subject_offering.create', 'subject_offering.update', 'subject_offering.delete', 'offering_enrollment.create', 'offering_enrollment.update', 'offering_enrollment.delete', 'teaching_assignment.create', 'teaching_assignment.delete', 'scheduled_session.create', 'scheduled_session.update', 'scheduled_session.delete', 'recurrence_rule.create', 'session_type.create', 'session_type.update', 'room.create', 'room.update', 'invitation.create', 'invitation.revoke', 'invitation.reissue', 'notification.mark_read', 'notification.mark_all_read', 'institution_config.update', 'institution.create', 'institution.suspended', 'institution.reactivated', 'institution.archived', 'calendar_event.create', 'calendar_event.update', 'calendar_event.delete'));--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_entity_check" CHECK ("audit_logs"."target_entity" IN ('announcement', 'assessment', 'assessment_question', 'assessment_choice', 'assessment_attempt', 'assignment', 'assignment_submission', 'attendance_record', 'content_item', 'content_attachment', 'grade_item', 'grade_entry', 'academic_year', 'academic_term', 'academic_program', 'academic_level', 'academic_cohort', 'academic_enrollment', 'subject', 'subject_offering', 'offering_enrollment', 'teaching_assignment', 'scheduled_session', 'recurrence_rule', 'session_type', 'room', 'invitation', 'notification', 'institution_config', 'institution', 'calendar_event'));--> statement-breakpoint
-- RLS (Direct Tenant pattern) — defense-in-depth tenant boundary, Phase 1 semantics
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "calendar_events_tenant_select" ON "calendar_events"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = app_security.validated_membership_institution());--> statement-breakpoint
CREATE POLICY "calendar_events_tenant_insert" ON "calendar_events"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = app_security.validated_membership_institution());--> statement-breakpoint
CREATE POLICY "calendar_events_tenant_update" ON "calendar_events"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = app_security.validated_membership_institution())
    WITH CHECK ("institution_id" = app_security.validated_membership_institution());--> statement-breakpoint
CREATE POLICY "calendar_events_tenant_delete" ON "calendar_events"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = app_security.validated_membership_institution());--> statement-breakpoint
-- Ensure the helper function remains executable for the PUBLIC policies
GRANT EXECUTE ON FUNCTION app_security.validated_membership_institution() TO PUBLIC;