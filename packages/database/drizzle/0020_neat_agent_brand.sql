CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"actor_membership_id" uuid NOT NULL,
	"actor_display_name" text,
	"actor_roles" text[] NOT NULL,
	"action" varchar(100) NOT NULL,
	"target_entity" varchar(50) NOT NULL,
	"target_entity_id" uuid,
	"target_label" varchar(255),
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_logs_action_check" CHECK ("audit_logs"."action" IN ('announcement.create','announcement.update','announcement.publish','announcement.archive','announcement.delete','assessment.create','assessment.update','assessment.delete','assessment_question.create','assessment_question.update','assessment_question.delete','assessment_question.reorder','assessment_choice.create','assessment_choice.update','assessment_choice.delete','assessment_attempt.start','assessment_attempt.save_answers','assessment_attempt.submit','assignment.create','assignment.update','assignment.delete','assignment.submit','attendance.record','content_item.create','content_item.update','content_item.publish','content_item.archive','content_attachment.create','content_attachment.confirm','grade_item.create','grade_item.update','grade_item.delete','grade_item.sync','grade_entry.save','grade_entry.update','academic_year.create','academic_year.update','academic_year.delete','academic_term.create','academic_term.update','academic_term.delete','academic_program.create','academic_program.update','academic_program.delete','academic_level.create','academic_level.update','academic_level.delete','academic_cohort.create','academic_cohort.update','academic_cohort.delete','academic_enrollment.create','academic_enrollment.update','academic_enrollment.delete','subject.create','subject.update','subject.delete','subject_offering.create','subject_offering.update','subject_offering.delete','offering_enrollment.create','offering_enrollment.update','offering_enrollment.delete','teaching_assignment.create','teaching_assignment.delete','scheduled_session.create','scheduled_session.update','scheduled_session.delete','recurrence_rule.create','session_type.create','session_type.update','room.create','room.update','invitation.create','invitation.revoke','invitation.reissue','notification.mark_read','notification.mark_all_read')),
	CONSTRAINT "audit_logs_target_entity_id_check" CHECK (("audit_logs"."action" = 'notification.mark_all_read' AND "audit_logs"."target_entity_id" IS NULL) OR ("audit_logs"."action" != 'notification.mark_all_read' AND "audit_logs"."target_entity_id" IS NOT NULL)),
	CONSTRAINT "audit_logs_target_entity_check" CHECK ("audit_logs"."target_entity" IN ('announcement','assessment','assessment_question','assessment_choice','assessment_attempt','assignment','assignment_submission','attendance_record','content_item','content_attachment','grade_item','grade_entry','academic_year','academic_term','academic_program','academic_level','academic_cohort','academic_enrollment','subject','subject_offering','offering_enrollment','teaching_assignment','scheduled_session','recurrence_rule','session_type','room','invitation','notification'))
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_fk" FOREIGN KEY ("institution_id","actor_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_institution_timestamp_idx" ON "audit_logs" USING btree ("institution_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_institution_action_idx" ON "audit_logs" USING btree ("institution_id","action","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_institution_actor_idx" ON "audit_logs" USING btree ("institution_id","actor_membership_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_institution_target_entity_idx" ON "audit_logs" USING btree ("institution_id","target_entity","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
-- Append-only trigger: reject UPDATE and DELETE on audit_logs
CREATE OR REPLACE FUNCTION "audit_logs_append_only_fn"()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: UPDATE is not permitted';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: DELETE is not permitted';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "audit_logs_append_only_trigger"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION "audit_logs_append_only_fn"();--> statement-breakpoint
-- V1 permission data: audit.read
INSERT INTO permissions (key, resource, action, description)
VALUES
  ('audit.read', 'audit', 'read', 'Read audit log entries')
ON CONFLICT (key) DO NOTHING;--> statement-breakpoint
-- V1 role-mapping data: admin +1
-- Grant to admin: audit.read
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.key = 'admin' AND p.key = 'audit.read'
ON CONFLICT DO NOTHING;
