CREATE TABLE "attendance_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"student_membership_id" uuid NOT NULL,
	"alert_type" text DEFAULT 'attendance_risk_threshold' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"risk_state_at_trigger" text NOT NULL,
	"breached_rules" text[] NOT NULL,
	"attendance_rate_at_trigger" numeric(5,2),
	"absence_count_at_trigger" integer NOT NULL,
	"countable_sessions_at_trigger" integer NOT NULL,
	"calculation_state_at_trigger" text NOT NULL,
	"policy_attendance_rate_threshold" numeric(5,2),
	"policy_absence_count_threshold" integer,
	"academic_year_id" uuid NOT NULL,
	"trigger_membership_id" uuid,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolution_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_alerts_alert_type_ck" CHECK ("attendance_alerts"."alert_type" IN ('attendance_risk_threshold')),
	CONSTRAINT "attendance_alerts_status_ck" CHECK ("attendance_alerts"."status" IN ('open', 'resolved')),
	CONSTRAINT "attendance_alerts_risk_state_ck" CHECK ("attendance_alerts"."risk_state_at_trigger" = 'at_risk'),
	CONSTRAINT "attendance_alerts_calculation_state_ck" CHECK ("attendance_alerts"."calculation_state_at_trigger" IN ('VALID', 'INCOMPLETE_DATA')),
	CONSTRAINT "attendance_alerts_breached_rules_ck" CHECK (cardinality("attendance_alerts"."breached_rules") >= 1 AND "attendance_alerts"."breached_rules" <@ ARRAY['attendance_rate_below_threshold', 'absence_count_at_or_above_threshold']),
	CONSTRAINT "attendance_alerts_counts_ck" CHECK ("attendance_alerts"."absence_count_at_trigger" >= 0 AND "attendance_alerts"."countable_sessions_at_trigger" >= 0),
	CONSTRAINT "attendance_alerts_rate_values_ck" CHECK (("attendance_alerts"."attendance_rate_at_trigger" IS NULL OR ("attendance_alerts"."attendance_rate_at_trigger" >= 0 AND "attendance_alerts"."attendance_rate_at_trigger" <= 100)) AND ("attendance_alerts"."policy_attendance_rate_threshold" IS NULL OR ("attendance_alerts"."policy_attendance_rate_threshold" > 0 AND "attendance_alerts"."policy_attendance_rate_threshold" <= 100)) AND ("attendance_alerts"."policy_absence_count_threshold" IS NULL OR "attendance_alerts"."policy_absence_count_threshold" >= 1)),
	CONSTRAINT "attendance_alerts_resolution_ck" CHECK (("attendance_alerts"."status" = 'open' AND "attendance_alerts"."resolved_at" IS NULL AND "attendance_alerts"."resolution_reason" IS NULL) OR ("attendance_alerts"."status" = 'resolved' AND "attendance_alerts"."resolved_at" IS NOT NULL AND "attendance_alerts"."resolution_reason" IS NOT NULL)),
	CONSTRAINT "attendance_alerts_resolved_after_opened_ck" CHECK ("attendance_alerts"."resolved_at" IS NULL OR "attendance_alerts"."resolved_at" >= "attendance_alerts"."opened_at")
);
--> statement-breakpoint
-- SEMANTIC DEDUPE (not time-window, not text): at most ONE open alert per
-- (institution, student, alert_type). This is the database half of the
-- dedupe contract; the application half is the
-- "ON CONFLICT (...) WHERE status = 'open' DO NOTHING" insert in
-- attendance-alert.service.ts. Together they guarantee that page refreshes,
-- repeated evaluations and concurrent mutations can never open duplicates.
CREATE UNIQUE INDEX "attendance_alerts_open_episode_unique" ON "attendance_alerts" ("institution_id", "student_membership_id", "alert_type") WHERE "status" = 'open';
--> statement-breakpoint
-- Keyset pagination index for GET /api/v1/attendance/alerts (opened_at DESC, id DESC).
CREATE INDEX "attendance_alerts_list_idx" ON "attendance_alerts" ("institution_id", "opened_at" DESC, "id" DESC);
--> statement-breakpoint
CREATE INDEX "attendance_alerts_student_idx" ON "attendance_alerts" ("institution_id", "student_membership_id", "status");
--> statement-breakpoint
ALTER TABLE "public"."attendance_alerts" ADD CONSTRAINT "attendance_alerts_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "public"."attendance_alerts" ADD CONSTRAINT "attendance_alerts_student_membership_fk" FOREIGN KEY ("institution_id", "student_membership_id") REFERENCES "public"."institution_memberships"("institution_id", "id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "public"."attendance_alerts" ADD CONSTRAINT "attendance_alerts_academic_year_fk" FOREIGN KEY ("institution_id", "academic_year_id") REFERENCES "public"."academic_years"("institution_id", "id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "public"."attendance_alerts" ADD CONSTRAINT "attendance_alerts_trigger_membership_fk" FOREIGN KEY ("institution_id", "trigger_membership_id") REFERENCES "public"."institution_memberships"("institution_id", "id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- RLS (defence in depth; same tenant pattern as 0026 institution_configs).
ALTER TABLE "public"."attendance_alerts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_alerts_tenant_select" ON "public"."attendance_alerts";
--> statement-breakpoint
CREATE POLICY "attendance_alerts_tenant_select" ON "public"."attendance_alerts" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_alerts_tenant_insert" ON "public"."attendance_alerts";
--> statement-breakpoint
CREATE POLICY "attendance_alerts_tenant_insert" ON "public"."attendance_alerts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_alerts_tenant_update" ON "public"."attendance_alerts";
--> statement-breakpoint
CREATE POLICY "attendance_alerts_tenant_update" ON "public"."attendance_alerts" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_alerts_tenant_delete" ON "public"."attendance_alerts";
--> statement-breakpoint
CREATE POLICY "attendance_alerts_tenant_delete" ON "public"."attendance_alerts" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
