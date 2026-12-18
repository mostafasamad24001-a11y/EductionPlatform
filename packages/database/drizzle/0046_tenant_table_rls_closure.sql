-- Complete tenant isolation for the holiday and question-bank tables added
-- after the original RLS migrations.
--
-- These tables are classified in tenant-ownership.ts and receive their
-- restricted-role privileges from ensureRestrictedRole. Policies remain
-- TO PUBLIC so the migration is independent of environment-specific roles.

ALTER TABLE "public"."holidays" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "holidays_tenant_select" ON "public"."holidays";
--> statement-breakpoint
CREATE POLICY "holidays_tenant_select" ON "public"."holidays" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "holidays_tenant_insert" ON "public"."holidays";
--> statement-breakpoint
CREATE POLICY "holidays_tenant_insert" ON "public"."holidays" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "holidays_tenant_update" ON "public"."holidays";
--> statement-breakpoint
CREATE POLICY "holidays_tenant_update" ON "public"."holidays" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "holidays_tenant_delete" ON "public"."holidays";
--> statement-breakpoint
CREATE POLICY "holidays_tenant_delete" ON "public"."holidays" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."questions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "questions_tenant_select" ON "public"."questions";
--> statement-breakpoint
CREATE POLICY "questions_tenant_select" ON "public"."questions" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "questions_tenant_insert" ON "public"."questions";
--> statement-breakpoint
CREATE POLICY "questions_tenant_insert" ON "public"."questions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "questions_tenant_update" ON "public"."questions";
--> statement-breakpoint
CREATE POLICY "questions_tenant_update" ON "public"."questions" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "questions_tenant_delete" ON "public"."questions";
--> statement-breakpoint
CREATE POLICY "questions_tenant_delete" ON "public"."questions" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."question_versions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "question_versions_tenant_select" ON "public"."question_versions";
--> statement-breakpoint
CREATE POLICY "question_versions_tenant_select" ON "public"."question_versions" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."questions" AS "q" WHERE "q"."id" = "question_versions"."question_id" AND "q"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "question_versions_tenant_insert" ON "public"."question_versions";
--> statement-breakpoint
CREATE POLICY "question_versions_tenant_insert" ON "public"."question_versions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (EXISTS (SELECT 1 FROM "public"."questions" AS "q" WHERE "q"."id" = "question_versions"."question_id" AND "q"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "question_versions_tenant_update" ON "public"."question_versions";
--> statement-breakpoint
CREATE POLICY "question_versions_tenant_update" ON "public"."question_versions" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."questions" AS "q" WHERE "q"."id" = "question_versions"."question_id" AND "q"."institution_id" = "app_security"."validated_membership_institution"())) WITH CHECK (EXISTS (SELECT 1 FROM "public"."questions" AS "q" WHERE "q"."id" = "question_versions"."question_id" AND "q"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "question_versions_tenant_delete" ON "public"."question_versions";
--> statement-breakpoint
CREATE POLICY "question_versions_tenant_delete" ON "public"."question_versions" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."questions" AS "q" WHERE "q"."id" = "question_versions"."question_id" AND "q"."institution_id" = "app_security"."validated_membership_institution"()));
