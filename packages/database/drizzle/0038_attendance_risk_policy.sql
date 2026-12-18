CREATE TABLE "attendance_risk_policies" (
	"institution_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"attendance_rate_threshold" numeric(5,2),
	"absence_count_threshold" integer,
	"updated_by_membership_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_risk_policies_rate_threshold_ck" CHECK ("attendance_risk_policies"."attendance_rate_threshold" IS NULL OR ("attendance_risk_policies"."attendance_rate_threshold" > 0 AND "attendance_risk_policies"."attendance_rate_threshold" <= 100)),
	CONSTRAINT "attendance_risk_policies_count_threshold_ck" CHECK ("attendance_risk_policies"."absence_count_threshold" IS NULL OR "attendance_risk_policies"."absence_count_threshold" >= 1)
);
--> statement-breakpoint
-- NO BACKFILL: a source audit (application code, schema, seeds, environment
-- files, documentation) found no attendance risk thresholds anywhere in the
-- repository. Thresholds are institution-configured; a NULL dimension means
-- "unconfigured" and evaluates to not_evaluable - never a silent "safe".
--> statement-breakpoint
ALTER TABLE "public"."attendance_risk_policies" ADD CONSTRAINT "attendance_risk_policies_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "public"."attendance_risk_policies" ADD CONSTRAINT "attendance_risk_policies_updated_by_membership_fk" FOREIGN KEY ("institution_id", "updated_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id", "id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- RLS (defence in depth; same tenant pattern as 0026 institution_configs).
ALTER TABLE "public"."attendance_risk_policies" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_risk_policies_tenant_select" ON "public"."attendance_risk_policies";
--> statement-breakpoint
CREATE POLICY "attendance_risk_policies_tenant_select" ON "public"."attendance_risk_policies" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_risk_policies_tenant_insert" ON "public"."attendance_risk_policies";
--> statement-breakpoint
CREATE POLICY "attendance_risk_policies_tenant_insert" ON "public"."attendance_risk_policies" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_risk_policies_tenant_update" ON "public"."attendance_risk_policies";
--> statement-breakpoint
CREATE POLICY "attendance_risk_policies_tenant_update" ON "public"."attendance_risk_policies" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_risk_policies_tenant_delete" ON "public"."attendance_risk_policies";
--> statement-breakpoint
CREATE POLICY "attendance_risk_policies_tenant_delete" ON "public"."attendance_risk_policies" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
