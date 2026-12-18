-- 0047_assignment_attachments_rls.sql
-- Close direct-tenant RLS coverage for the assignment attachment table
-- introduced by migration 0033.

ALTER TABLE "public"."assignment_attachments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_attachments_tenant_select" ON "public"."assignment_attachments";
--> statement-breakpoint
CREATE POLICY "assignment_attachments_tenant_select" ON "public"."assignment_attachments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_attachments_tenant_insert" ON "public"."assignment_attachments";
--> statement-breakpoint
CREATE POLICY "assignment_attachments_tenant_insert" ON "public"."assignment_attachments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_attachments_tenant_update" ON "public"."assignment_attachments";
--> statement-breakpoint
CREATE POLICY "assignment_attachments_tenant_update" ON "public"."assignment_attachments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_attachments_tenant_delete" ON "public"."assignment_attachments";
--> statement-breakpoint
CREATE POLICY "assignment_attachments_tenant_delete" ON "public"."assignment_attachments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
