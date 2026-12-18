CREATE TABLE "institution_configs" (
	"institution_id" uuid PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"summary" text,
	"default_academic_year_id" uuid,
	"supported_locales" text[] DEFAULT '{en,ar}' NOT NULL,
	"week_start_day" smallint DEFAULT 1 NOT NULL,
	"primary_color" text,
	"secondary_color" text,
	"enabled_features" text[] DEFAULT '{announcements,reports,content}' NOT NULL,
	"support_email" text,
	"support_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "institution_configs_version_ck" CHECK ("institution_configs"."version" >= 1),
	CONSTRAINT "institution_configs_summary_ck" CHECK ("institution_configs"."summary" IS NULL OR char_length("institution_configs"."summary") <= 500),
	CONSTRAINT "institution_configs_supported_locales_ck" CHECK (cardinality("institution_configs"."supported_locales") >= 1
          AND cardinality("institution_configs"."supported_locales") = array_length("institution_configs"."supported_locales", 1)
          AND "institution_configs"."supported_locales" <@ ARRAY['en','ar']::text[]),
	CONSTRAINT "institution_configs_week_start_day_ck" CHECK ("institution_configs"."week_start_day" BETWEEN 0 AND 6),
	CONSTRAINT "institution_configs_primary_color_ck" CHECK ("institution_configs"."primary_color" IS NULL OR "institution_configs"."primary_color" ~ '^#[0-9A-Fa-f]{6}$'),
	CONSTRAINT "institution_configs_secondary_color_ck" CHECK ("institution_configs"."secondary_color" IS NULL OR "institution_configs"."secondary_color" ~ '^#[0-9A-Fa-f]{6}$'),
	CONSTRAINT "institution_configs_enabled_features_ck" CHECK (cardinality("institution_configs"."enabled_features") >= 1
          AND cardinality("institution_configs"."enabled_features") = array_length("institution_configs"."enabled_features", 1)
          AND "institution_configs"."enabled_features" <@ ARRAY['announcements','reports','content']::text[]),
	CONSTRAINT "institution_configs_support_email_ck" CHECK ("institution_configs"."support_email" IS NULL OR "institution_configs"."support_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
	CONSTRAINT "institution_configs_support_url_ck" CHECK ("institution_configs"."support_url" IS NULL OR "institution_configs"."support_url" ~ '^https://[^[:space:]]+$')
);
--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_action_check";--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_target_entity_check";--> statement-breakpoint
ALTER TABLE "institution_configs" ADD CONSTRAINT "institution_configs_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institution_configs" ADD CONSTRAINT "institution_configs_academic_year_fk" FOREIGN KEY ("institution_id","default_academic_year_id") REFERENCES "public"."academic_years"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_action_check" CHECK ("audit_logs"."action" IN ('announcement.create', 'announcement.update', 'announcement.publish', 'announcement.archive', 'announcement.delete', 'assessment.create', 'assessment.update', 'assessment.delete', 'assessment_question.create', 'assessment_question.update', 'assessment_question.delete', 'assessment_question.reorder', 'assessment_choice.create', 'assessment_choice.update', 'assessment_choice.delete', 'assessment_attempt.start', 'assessment_attempt.save_answers', 'assessment_attempt.submit', 'assignment.create', 'assignment.update', 'assignment.delete', 'assignment.submit', 'attendance.record', 'content_item.create', 'content_item.update', 'content_item.publish', 'content_item.archive', 'content_attachment.create', 'content_attachment.confirm', 'grade_item.create', 'grade_item.update', 'grade_item.delete', 'grade_item.sync', 'grade_entry.save', 'grade_entry.update', 'academic_year.create', 'academic_year.update', 'academic_year.delete', 'academic_term.create', 'academic_term.update', 'academic_term.delete', 'academic_program.create', 'academic_program.update', 'academic_program.delete', 'academic_level.create', 'academic_level.update', 'academic_level.delete', 'academic_cohort.create', 'academic_cohort.update', 'academic_cohort.delete', 'academic_enrollment.create', 'academic_enrollment.update', 'academic_enrollment.delete', 'subject.create', 'subject.update', 'subject.delete', 'subject_offering.create', 'subject_offering.update', 'subject_offering.delete', 'offering_enrollment.create', 'offering_enrollment.update', 'offering_enrollment.delete', 'teaching_assignment.create', 'teaching_assignment.delete', 'scheduled_session.create', 'scheduled_session.update', 'scheduled_session.delete', 'recurrence_rule.create', 'session_type.create', 'session_type.update', 'room.create', 'room.update', 'invitation.create', 'invitation.revoke', 'invitation.reissue', 'notification.mark_read', 'notification.mark_all_read', 'institution_config.update'));--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_entity_check" CHECK ("audit_logs"."target_entity" IN ('announcement', 'assessment', 'assessment_question', 'assessment_choice', 'assessment_attempt', 'assignment', 'assignment_submission', 'attendance_record', 'content_item', 'content_attachment', 'grade_item', 'grade_entry', 'academic_year', 'academic_term', 'academic_program', 'academic_level', 'academic_cohort', 'academic_enrollment', 'subject', 'subject_offering', 'offering_enrollment', 'teaching_assignment', 'scheduled_session', 'recurrence_rule', 'session_type', 'room', 'invitation', 'notification', 'institution_config'));
--> statement-breakpoint
-- Backfill: exactly one configuration row per institution that exists at the
-- time this migration runs, using the centralized deterministic defaults from
-- the schema (version 1, {en,ar}, week start 1, every V1 feature surface
-- enabled). ON CONFLICT keeps the step idempotent if the migration is ever
-- replayed against a partially migrated database.
INSERT INTO "public"."institution_configs" ("institution_id")
SELECT "id" FROM "public"."institutions"
ON CONFLICT ("institution_id") DO NOTHING;
--> statement-breakpoint
-- Row-Level Security — same shape as migration 0022 for every DIRECT_TENANT
-- table: ENABLE (never FORCE), four explicit per-operation policies TO PUBLIC,
-- ownership proven by app_security.validated_membership_institution().
ALTER TABLE "public"."institution_configs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_configs_tenant_select" ON "public"."institution_configs";
--> statement-breakpoint
CREATE POLICY "institution_configs_tenant_select" ON "public"."institution_configs" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_configs_tenant_insert" ON "public"."institution_configs";
--> statement-breakpoint
CREATE POLICY "institution_configs_tenant_insert" ON "public"."institution_configs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_configs_tenant_update" ON "public"."institution_configs";
--> statement-breakpoint
CREATE POLICY "institution_configs_tenant_update" ON "public"."institution_configs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_configs_tenant_delete" ON "public"."institution_configs";
--> statement-breakpoint
CREATE POLICY "institution_configs_tenant_delete" ON "public"."institution_configs" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());