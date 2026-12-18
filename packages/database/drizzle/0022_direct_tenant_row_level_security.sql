-- Direct-tenant Row-Level Security (Phase 1 - database RLS enablement).
--
-- Scope is deliberately minimal and registry-driven. This migration contains ONLY:
--   * one policy helper function, app_security.validated_membership_institution()
--   * ROW LEVEL SECURITY enabled on the 37 DIRECT_TENANT tables of
--     packages/database/src/security/tenant-ownership.ts (the classification authority)
--   * exactly four explicit per-operation policies on each of those tables
--   * the PUBLIC execute grant for the new helper function
-- It contains NO new tables, NO column changes, NO FORCE ROW LEVEL SECURITY,
-- NO policies on tenant-root, transitive, identity, platform or system-catalog
-- tables, NO database roles (the restricted testing role is provisioned by
-- repository tooling: pnpm local:db:prepare-rls-role), and NO permission or
-- role-mapping changes (still 45 public tables, 29 permissions, 55 mappings).
--
-- Policy shape (identical expression on every table, per-operation explicit):
--   SELECT   USING  (institution_id = app_security.validated_membership_institution())
--   INSERT   WITH CHECK (institution_id = app_security.validated_membership_institution())
--   UPDATE   USING + WITH CHECK (blocks cross-tenant reads and reassignment)
--   DELETE   USING  (institution_id = app_security.validated_membership_institution())
--   names: <table>_tenant_select | <table>_tenant_insert | <table>_tenant_update | <table>_tenant_delete
--
-- Semantics (fail closed, NULL safe - NULL never equals NULL, so an absent,
-- incomplete, malformed, spoofed or JWT-only context sees zero rows):
--   The helper is SECURITY DEFINER so it can prove the acting membership against
--   identity tables without recursing into membership policies. It returns the
--   membership's institution only when ALL of the following hold in the current
--   transaction: the context membership exists, belongs to the context
--   application user (GUC or auth-subject derived), belongs to the context
--   institution, and membership + application user + institution are all
--   'active'. Under a JWT claims source the 0021 helpers resolve tenant scope to
--   NULL, so a token alone never grants tenant access. Platform-admin is never
--   consulted: RLS is defense-in-depth, not a bypass and not RBAC.
--
-- Policies are TO PUBLIC so a fresh replay produces identical policies before
-- any environment-specific role exists. FORCE is intentionally not set: the
-- table owner (privileged backend/migrations/seeds) keeps owner-bypass, so the
-- application stays correct on its existing privileged connection while
-- restricted-role paths are isolated. Policies are re-runnable
-- (DROP POLICY IF EXISTS + CREATE POLICY).

CREATE OR REPLACE FUNCTION "app_security"."validated_membership_institution"() RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  select "m"."institution_id"
  from "public"."institution_memberships" as "m"
  inner join "public"."application_users" as "u"
    on "u"."id" = "m"."user_id"
  inner join "public"."institutions" as "i"
    on "i"."id" = "m"."institution_id"
  where "m"."id" = "app_security"."membership_id"()
    and "m"."user_id" = "app_security"."application_user_id"()
    and "m"."institution_id" = "app_security"."institution_id"()
    and "m"."status" = 'active'
    and "u"."status" = 'active'
    and "i"."status" = 'active'
  limit 1;
$$;

GRANT EXECUTE ON FUNCTION "app_security"."validated_membership_institution"() TO PUBLIC;
--> statement-breakpoint
ALTER TABLE "public"."academic_cohorts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_cohorts_tenant_select" ON "public"."academic_cohorts";
--> statement-breakpoint
CREATE POLICY "academic_cohorts_tenant_select" ON "public"."academic_cohorts" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_cohorts_tenant_insert" ON "public"."academic_cohorts";
--> statement-breakpoint
CREATE POLICY "academic_cohorts_tenant_insert" ON "public"."academic_cohorts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_cohorts_tenant_update" ON "public"."academic_cohorts";
--> statement-breakpoint
CREATE POLICY "academic_cohorts_tenant_update" ON "public"."academic_cohorts" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_cohorts_tenant_delete" ON "public"."academic_cohorts";
--> statement-breakpoint
CREATE POLICY "academic_cohorts_tenant_delete" ON "public"."academic_cohorts" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."academic_enrollments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_enrollments_tenant_select" ON "public"."academic_enrollments";
--> statement-breakpoint
CREATE POLICY "academic_enrollments_tenant_select" ON "public"."academic_enrollments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_enrollments_tenant_insert" ON "public"."academic_enrollments";
--> statement-breakpoint
CREATE POLICY "academic_enrollments_tenant_insert" ON "public"."academic_enrollments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_enrollments_tenant_update" ON "public"."academic_enrollments";
--> statement-breakpoint
CREATE POLICY "academic_enrollments_tenant_update" ON "public"."academic_enrollments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_enrollments_tenant_delete" ON "public"."academic_enrollments";
--> statement-breakpoint
CREATE POLICY "academic_enrollments_tenant_delete" ON "public"."academic_enrollments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."academic_levels" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_levels_tenant_select" ON "public"."academic_levels";
--> statement-breakpoint
CREATE POLICY "academic_levels_tenant_select" ON "public"."academic_levels" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_levels_tenant_insert" ON "public"."academic_levels";
--> statement-breakpoint
CREATE POLICY "academic_levels_tenant_insert" ON "public"."academic_levels" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_levels_tenant_update" ON "public"."academic_levels";
--> statement-breakpoint
CREATE POLICY "academic_levels_tenant_update" ON "public"."academic_levels" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_levels_tenant_delete" ON "public"."academic_levels";
--> statement-breakpoint
CREATE POLICY "academic_levels_tenant_delete" ON "public"."academic_levels" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."academic_programs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_programs_tenant_select" ON "public"."academic_programs";
--> statement-breakpoint
CREATE POLICY "academic_programs_tenant_select" ON "public"."academic_programs" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_programs_tenant_insert" ON "public"."academic_programs";
--> statement-breakpoint
CREATE POLICY "academic_programs_tenant_insert" ON "public"."academic_programs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_programs_tenant_update" ON "public"."academic_programs";
--> statement-breakpoint
CREATE POLICY "academic_programs_tenant_update" ON "public"."academic_programs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_programs_tenant_delete" ON "public"."academic_programs";
--> statement-breakpoint
CREATE POLICY "academic_programs_tenant_delete" ON "public"."academic_programs" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."academic_terms" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_terms_tenant_select" ON "public"."academic_terms";
--> statement-breakpoint
CREATE POLICY "academic_terms_tenant_select" ON "public"."academic_terms" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_terms_tenant_insert" ON "public"."academic_terms";
--> statement-breakpoint
CREATE POLICY "academic_terms_tenant_insert" ON "public"."academic_terms" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_terms_tenant_update" ON "public"."academic_terms";
--> statement-breakpoint
CREATE POLICY "academic_terms_tenant_update" ON "public"."academic_terms" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_terms_tenant_delete" ON "public"."academic_terms";
--> statement-breakpoint
CREATE POLICY "academic_terms_tenant_delete" ON "public"."academic_terms" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."academic_years" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_years_tenant_select" ON "public"."academic_years";
--> statement-breakpoint
CREATE POLICY "academic_years_tenant_select" ON "public"."academic_years" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_years_tenant_insert" ON "public"."academic_years";
--> statement-breakpoint
CREATE POLICY "academic_years_tenant_insert" ON "public"."academic_years" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_years_tenant_update" ON "public"."academic_years";
--> statement-breakpoint
CREATE POLICY "academic_years_tenant_update" ON "public"."academic_years" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "academic_years_tenant_delete" ON "public"."academic_years";
--> statement-breakpoint
CREATE POLICY "academic_years_tenant_delete" ON "public"."academic_years" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."announcements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "announcements_tenant_select" ON "public"."announcements";
--> statement-breakpoint
CREATE POLICY "announcements_tenant_select" ON "public"."announcements" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "announcements_tenant_insert" ON "public"."announcements";
--> statement-breakpoint
CREATE POLICY "announcements_tenant_insert" ON "public"."announcements" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "announcements_tenant_update" ON "public"."announcements";
--> statement-breakpoint
CREATE POLICY "announcements_tenant_update" ON "public"."announcements" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "announcements_tenant_delete" ON "public"."announcements";
--> statement-breakpoint
CREATE POLICY "announcements_tenant_delete" ON "public"."announcements" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assessment_attempt_answer_choices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answer_choices_tenant_select" ON "public"."assessment_attempt_answer_choices";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answer_choices_tenant_select" ON "public"."assessment_attempt_answer_choices" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answer_choices_tenant_insert" ON "public"."assessment_attempt_answer_choices";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answer_choices_tenant_insert" ON "public"."assessment_attempt_answer_choices" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answer_choices_tenant_update" ON "public"."assessment_attempt_answer_choices";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answer_choices_tenant_update" ON "public"."assessment_attempt_answer_choices" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answer_choices_tenant_delete" ON "public"."assessment_attempt_answer_choices";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answer_choices_tenant_delete" ON "public"."assessment_attempt_answer_choices" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assessment_attempt_answers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answers_tenant_select" ON "public"."assessment_attempt_answers";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answers_tenant_select" ON "public"."assessment_attempt_answers" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answers_tenant_insert" ON "public"."assessment_attempt_answers";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answers_tenant_insert" ON "public"."assessment_attempt_answers" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answers_tenant_update" ON "public"."assessment_attempt_answers";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answers_tenant_update" ON "public"."assessment_attempt_answers" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempt_answers_tenant_delete" ON "public"."assessment_attempt_answers";
--> statement-breakpoint
CREATE POLICY "assessment_attempt_answers_tenant_delete" ON "public"."assessment_attempt_answers" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assessment_attempts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempts_tenant_select" ON "public"."assessment_attempts";
--> statement-breakpoint
CREATE POLICY "assessment_attempts_tenant_select" ON "public"."assessment_attempts" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempts_tenant_insert" ON "public"."assessment_attempts";
--> statement-breakpoint
CREATE POLICY "assessment_attempts_tenant_insert" ON "public"."assessment_attempts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempts_tenant_update" ON "public"."assessment_attempts";
--> statement-breakpoint
CREATE POLICY "assessment_attempts_tenant_update" ON "public"."assessment_attempts" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_attempts_tenant_delete" ON "public"."assessment_attempts";
--> statement-breakpoint
CREATE POLICY "assessment_attempts_tenant_delete" ON "public"."assessment_attempts" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assessment_question_choices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_question_choices_tenant_select" ON "public"."assessment_question_choices";
--> statement-breakpoint
CREATE POLICY "assessment_question_choices_tenant_select" ON "public"."assessment_question_choices" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_question_choices_tenant_insert" ON "public"."assessment_question_choices";
--> statement-breakpoint
CREATE POLICY "assessment_question_choices_tenant_insert" ON "public"."assessment_question_choices" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_question_choices_tenant_update" ON "public"."assessment_question_choices";
--> statement-breakpoint
CREATE POLICY "assessment_question_choices_tenant_update" ON "public"."assessment_question_choices" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_question_choices_tenant_delete" ON "public"."assessment_question_choices";
--> statement-breakpoint
CREATE POLICY "assessment_question_choices_tenant_delete" ON "public"."assessment_question_choices" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assessment_questions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_questions_tenant_select" ON "public"."assessment_questions";
--> statement-breakpoint
CREATE POLICY "assessment_questions_tenant_select" ON "public"."assessment_questions" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_questions_tenant_insert" ON "public"."assessment_questions";
--> statement-breakpoint
CREATE POLICY "assessment_questions_tenant_insert" ON "public"."assessment_questions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_questions_tenant_update" ON "public"."assessment_questions";
--> statement-breakpoint
CREATE POLICY "assessment_questions_tenant_update" ON "public"."assessment_questions" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessment_questions_tenant_delete" ON "public"."assessment_questions";
--> statement-breakpoint
CREATE POLICY "assessment_questions_tenant_delete" ON "public"."assessment_questions" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assessments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assessments_tenant_select" ON "public"."assessments";
--> statement-breakpoint
CREATE POLICY "assessments_tenant_select" ON "public"."assessments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessments_tenant_insert" ON "public"."assessments";
--> statement-breakpoint
CREATE POLICY "assessments_tenant_insert" ON "public"."assessments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessments_tenant_update" ON "public"."assessments";
--> statement-breakpoint
CREATE POLICY "assessments_tenant_update" ON "public"."assessments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assessments_tenant_delete" ON "public"."assessments";
--> statement-breakpoint
CREATE POLICY "assessments_tenant_delete" ON "public"."assessments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assignment_submissions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_submissions_tenant_select" ON "public"."assignment_submissions";
--> statement-breakpoint
CREATE POLICY "assignment_submissions_tenant_select" ON "public"."assignment_submissions" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_submissions_tenant_insert" ON "public"."assignment_submissions";
--> statement-breakpoint
CREATE POLICY "assignment_submissions_tenant_insert" ON "public"."assignment_submissions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_submissions_tenant_update" ON "public"."assignment_submissions";
--> statement-breakpoint
CREATE POLICY "assignment_submissions_tenant_update" ON "public"."assignment_submissions" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignment_submissions_tenant_delete" ON "public"."assignment_submissions";
--> statement-breakpoint
CREATE POLICY "assignment_submissions_tenant_delete" ON "public"."assignment_submissions" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."assignments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "assignments_tenant_select" ON "public"."assignments";
--> statement-breakpoint
CREATE POLICY "assignments_tenant_select" ON "public"."assignments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignments_tenant_insert" ON "public"."assignments";
--> statement-breakpoint
CREATE POLICY "assignments_tenant_insert" ON "public"."assignments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignments_tenant_update" ON "public"."assignments";
--> statement-breakpoint
CREATE POLICY "assignments_tenant_update" ON "public"."assignments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "assignments_tenant_delete" ON "public"."assignments";
--> statement-breakpoint
CREATE POLICY "assignments_tenant_delete" ON "public"."assignments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."attendance_records" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_records_tenant_select" ON "public"."attendance_records";
--> statement-breakpoint
CREATE POLICY "attendance_records_tenant_select" ON "public"."attendance_records" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_records_tenant_insert" ON "public"."attendance_records";
--> statement-breakpoint
CREATE POLICY "attendance_records_tenant_insert" ON "public"."attendance_records" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_records_tenant_update" ON "public"."attendance_records";
--> statement-breakpoint
CREATE POLICY "attendance_records_tenant_update" ON "public"."attendance_records" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "attendance_records_tenant_delete" ON "public"."attendance_records";
--> statement-breakpoint
CREATE POLICY "attendance_records_tenant_delete" ON "public"."attendance_records" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_logs_tenant_select" ON "public"."audit_logs";
--> statement-breakpoint
CREATE POLICY "audit_logs_tenant_select" ON "public"."audit_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_logs_tenant_insert" ON "public"."audit_logs";
--> statement-breakpoint
CREATE POLICY "audit_logs_tenant_insert" ON "public"."audit_logs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_logs_tenant_update" ON "public"."audit_logs";
--> statement-breakpoint
CREATE POLICY "audit_logs_tenant_update" ON "public"."audit_logs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_logs_tenant_delete" ON "public"."audit_logs";
--> statement-breakpoint
CREATE POLICY "audit_logs_tenant_delete" ON "public"."audit_logs" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."content_attachments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "content_attachments_tenant_select" ON "public"."content_attachments";
--> statement-breakpoint
CREATE POLICY "content_attachments_tenant_select" ON "public"."content_attachments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "content_attachments_tenant_insert" ON "public"."content_attachments";
--> statement-breakpoint
CREATE POLICY "content_attachments_tenant_insert" ON "public"."content_attachments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "content_attachments_tenant_update" ON "public"."content_attachments";
--> statement-breakpoint
CREATE POLICY "content_attachments_tenant_update" ON "public"."content_attachments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "content_attachments_tenant_delete" ON "public"."content_attachments";
--> statement-breakpoint
CREATE POLICY "content_attachments_tenant_delete" ON "public"."content_attachments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."content_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "content_items_tenant_select" ON "public"."content_items";
--> statement-breakpoint
CREATE POLICY "content_items_tenant_select" ON "public"."content_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "content_items_tenant_insert" ON "public"."content_items";
--> statement-breakpoint
CREATE POLICY "content_items_tenant_insert" ON "public"."content_items" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "content_items_tenant_update" ON "public"."content_items";
--> statement-breakpoint
CREATE POLICY "content_items_tenant_update" ON "public"."content_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "content_items_tenant_delete" ON "public"."content_items";
--> statement-breakpoint
CREATE POLICY "content_items_tenant_delete" ON "public"."content_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."grade_entries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entries_tenant_select" ON "public"."grade_entries";
--> statement-breakpoint
CREATE POLICY "grade_entries_tenant_select" ON "public"."grade_entries" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entries_tenant_insert" ON "public"."grade_entries";
--> statement-breakpoint
CREATE POLICY "grade_entries_tenant_insert" ON "public"."grade_entries" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entries_tenant_update" ON "public"."grade_entries";
--> statement-breakpoint
CREATE POLICY "grade_entries_tenant_update" ON "public"."grade_entries" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entries_tenant_delete" ON "public"."grade_entries";
--> statement-breakpoint
CREATE POLICY "grade_entries_tenant_delete" ON "public"."grade_entries" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."grade_entry_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entry_history_tenant_select" ON "public"."grade_entry_history";
--> statement-breakpoint
CREATE POLICY "grade_entry_history_tenant_select" ON "public"."grade_entry_history" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entry_history_tenant_insert" ON "public"."grade_entry_history";
--> statement-breakpoint
CREATE POLICY "grade_entry_history_tenant_insert" ON "public"."grade_entry_history" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entry_history_tenant_update" ON "public"."grade_entry_history";
--> statement-breakpoint
CREATE POLICY "grade_entry_history_tenant_update" ON "public"."grade_entry_history" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_entry_history_tenant_delete" ON "public"."grade_entry_history";
--> statement-breakpoint
CREATE POLICY "grade_entry_history_tenant_delete" ON "public"."grade_entry_history" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."grade_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_items_tenant_select" ON "public"."grade_items";
--> statement-breakpoint
CREATE POLICY "grade_items_tenant_select" ON "public"."grade_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_items_tenant_insert" ON "public"."grade_items";
--> statement-breakpoint
CREATE POLICY "grade_items_tenant_insert" ON "public"."grade_items" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_items_tenant_update" ON "public"."grade_items";
--> statement-breakpoint
CREATE POLICY "grade_items_tenant_update" ON "public"."grade_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "grade_items_tenant_delete" ON "public"."grade_items";
--> statement-breakpoint
CREATE POLICY "grade_items_tenant_delete" ON "public"."grade_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."institution_memberships" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_memberships_tenant_select" ON "public"."institution_memberships";
--> statement-breakpoint
CREATE POLICY "institution_memberships_tenant_select" ON "public"."institution_memberships" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_memberships_tenant_insert" ON "public"."institution_memberships";
--> statement-breakpoint
CREATE POLICY "institution_memberships_tenant_insert" ON "public"."institution_memberships" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_memberships_tenant_update" ON "public"."institution_memberships";
--> statement-breakpoint
CREATE POLICY "institution_memberships_tenant_update" ON "public"."institution_memberships" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "institution_memberships_tenant_delete" ON "public"."institution_memberships";
--> statement-breakpoint
CREATE POLICY "institution_memberships_tenant_delete" ON "public"."institution_memberships" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."notification_recipients" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_recipients_tenant_select" ON "public"."notification_recipients";
--> statement-breakpoint
CREATE POLICY "notification_recipients_tenant_select" ON "public"."notification_recipients" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_recipients_tenant_insert" ON "public"."notification_recipients";
--> statement-breakpoint
CREATE POLICY "notification_recipients_tenant_insert" ON "public"."notification_recipients" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_recipients_tenant_update" ON "public"."notification_recipients";
--> statement-breakpoint
CREATE POLICY "notification_recipients_tenant_update" ON "public"."notification_recipients" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_recipients_tenant_delete" ON "public"."notification_recipients";
--> statement-breakpoint
CREATE POLICY "notification_recipients_tenant_delete" ON "public"."notification_recipients" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "notifications_tenant_select" ON "public"."notifications";
--> statement-breakpoint
CREATE POLICY "notifications_tenant_select" ON "public"."notifications" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "notifications_tenant_insert" ON "public"."notifications";
--> statement-breakpoint
CREATE POLICY "notifications_tenant_insert" ON "public"."notifications" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "notifications_tenant_update" ON "public"."notifications";
--> statement-breakpoint
CREATE POLICY "notifications_tenant_update" ON "public"."notifications" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "notifications_tenant_delete" ON "public"."notifications";
--> statement-breakpoint
CREATE POLICY "notifications_tenant_delete" ON "public"."notifications" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."offering_enrollments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "offering_enrollments_tenant_select" ON "public"."offering_enrollments";
--> statement-breakpoint
CREATE POLICY "offering_enrollments_tenant_select" ON "public"."offering_enrollments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "offering_enrollments_tenant_insert" ON "public"."offering_enrollments";
--> statement-breakpoint
CREATE POLICY "offering_enrollments_tenant_insert" ON "public"."offering_enrollments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "offering_enrollments_tenant_update" ON "public"."offering_enrollments";
--> statement-breakpoint
CREATE POLICY "offering_enrollments_tenant_update" ON "public"."offering_enrollments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "offering_enrollments_tenant_delete" ON "public"."offering_enrollments";
--> statement-breakpoint
CREATE POLICY "offering_enrollments_tenant_delete" ON "public"."offering_enrollments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."rooms" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "rooms_tenant_select" ON "public"."rooms";
--> statement-breakpoint
CREATE POLICY "rooms_tenant_select" ON "public"."rooms" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "rooms_tenant_insert" ON "public"."rooms";
--> statement-breakpoint
CREATE POLICY "rooms_tenant_insert" ON "public"."rooms" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "rooms_tenant_update" ON "public"."rooms";
--> statement-breakpoint
CREATE POLICY "rooms_tenant_update" ON "public"."rooms" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "rooms_tenant_delete" ON "public"."rooms";
--> statement-breakpoint
CREATE POLICY "rooms_tenant_delete" ON "public"."rooms" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."scheduled_session_recurrence_exceptions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_exceptions_tenant_select" ON "public"."scheduled_session_recurrence_exceptions";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_exceptions_tenant_select" ON "public"."scheduled_session_recurrence_exceptions" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_exceptions_tenant_insert" ON "public"."scheduled_session_recurrence_exceptions";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_exceptions_tenant_insert" ON "public"."scheduled_session_recurrence_exceptions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_exceptions_tenant_update" ON "public"."scheduled_session_recurrence_exceptions";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_exceptions_tenant_update" ON "public"."scheduled_session_recurrence_exceptions" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_exceptions_tenant_delete" ON "public"."scheduled_session_recurrence_exceptions";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_exceptions_tenant_delete" ON "public"."scheduled_session_recurrence_exceptions" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."scheduled_session_recurrence_rule_teachers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_teachers_tenant_select" ON "public"."scheduled_session_recurrence_rule_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_teachers_tenant_select" ON "public"."scheduled_session_recurrence_rule_teachers" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_teachers_tenant_insert" ON "public"."scheduled_session_recurrence_rule_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_teachers_tenant_insert" ON "public"."scheduled_session_recurrence_rule_teachers" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_teachers_tenant_update" ON "public"."scheduled_session_recurrence_rule_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_teachers_tenant_update" ON "public"."scheduled_session_recurrence_rule_teachers" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_teachers_tenant_delete" ON "public"."scheduled_session_recurrence_rule_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_teachers_tenant_delete" ON "public"."scheduled_session_recurrence_rule_teachers" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."scheduled_session_recurrence_rule_weekdays" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_weekdays_tenant_select" ON "public"."scheduled_session_recurrence_rule_weekdays";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_weekdays_tenant_select" ON "public"."scheduled_session_recurrence_rule_weekdays" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_weekdays_tenant_insert" ON "public"."scheduled_session_recurrence_rule_weekdays";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_weekdays_tenant_insert" ON "public"."scheduled_session_recurrence_rule_weekdays" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_weekdays_tenant_update" ON "public"."scheduled_session_recurrence_rule_weekdays";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_weekdays_tenant_update" ON "public"."scheduled_session_recurrence_rule_weekdays" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rule_weekdays_tenant_delete" ON "public"."scheduled_session_recurrence_rule_weekdays";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rule_weekdays_tenant_delete" ON "public"."scheduled_session_recurrence_rule_weekdays" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."scheduled_session_recurrence_rules" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rules_tenant_select" ON "public"."scheduled_session_recurrence_rules";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rules_tenant_select" ON "public"."scheduled_session_recurrence_rules" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rules_tenant_insert" ON "public"."scheduled_session_recurrence_rules";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rules_tenant_insert" ON "public"."scheduled_session_recurrence_rules" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rules_tenant_update" ON "public"."scheduled_session_recurrence_rules";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rules_tenant_update" ON "public"."scheduled_session_recurrence_rules" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_recurrence_rules_tenant_delete" ON "public"."scheduled_session_recurrence_rules";
--> statement-breakpoint
CREATE POLICY "scheduled_session_recurrence_rules_tenant_delete" ON "public"."scheduled_session_recurrence_rules" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."scheduled_session_teachers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_teachers_tenant_select" ON "public"."scheduled_session_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_teachers_tenant_select" ON "public"."scheduled_session_teachers" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_teachers_tenant_insert" ON "public"."scheduled_session_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_teachers_tenant_insert" ON "public"."scheduled_session_teachers" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_teachers_tenant_update" ON "public"."scheduled_session_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_teachers_tenant_update" ON "public"."scheduled_session_teachers" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_session_teachers_tenant_delete" ON "public"."scheduled_session_teachers";
--> statement-breakpoint
CREATE POLICY "scheduled_session_teachers_tenant_delete" ON "public"."scheduled_session_teachers" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."scheduled_sessions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_sessions_tenant_select" ON "public"."scheduled_sessions";
--> statement-breakpoint
CREATE POLICY "scheduled_sessions_tenant_select" ON "public"."scheduled_sessions" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_sessions_tenant_insert" ON "public"."scheduled_sessions";
--> statement-breakpoint
CREATE POLICY "scheduled_sessions_tenant_insert" ON "public"."scheduled_sessions" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_sessions_tenant_update" ON "public"."scheduled_sessions";
--> statement-breakpoint
CREATE POLICY "scheduled_sessions_tenant_update" ON "public"."scheduled_sessions" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "scheduled_sessions_tenant_delete" ON "public"."scheduled_sessions";
--> statement-breakpoint
CREATE POLICY "scheduled_sessions_tenant_delete" ON "public"."scheduled_sessions" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."session_types" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "session_types_tenant_select" ON "public"."session_types";
--> statement-breakpoint
CREATE POLICY "session_types_tenant_select" ON "public"."session_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "session_types_tenant_insert" ON "public"."session_types";
--> statement-breakpoint
CREATE POLICY "session_types_tenant_insert" ON "public"."session_types" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "session_types_tenant_update" ON "public"."session_types";
--> statement-breakpoint
CREATE POLICY "session_types_tenant_update" ON "public"."session_types" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "session_types_tenant_delete" ON "public"."session_types";
--> statement-breakpoint
CREATE POLICY "session_types_tenant_delete" ON "public"."session_types" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."subject_offerings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "subject_offerings_tenant_select" ON "public"."subject_offerings";
--> statement-breakpoint
CREATE POLICY "subject_offerings_tenant_select" ON "public"."subject_offerings" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "subject_offerings_tenant_insert" ON "public"."subject_offerings";
--> statement-breakpoint
CREATE POLICY "subject_offerings_tenant_insert" ON "public"."subject_offerings" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "subject_offerings_tenant_update" ON "public"."subject_offerings";
--> statement-breakpoint
CREATE POLICY "subject_offerings_tenant_update" ON "public"."subject_offerings" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "subject_offerings_tenant_delete" ON "public"."subject_offerings";
--> statement-breakpoint
CREATE POLICY "subject_offerings_tenant_delete" ON "public"."subject_offerings" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."subjects" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "subjects_tenant_select" ON "public"."subjects";
--> statement-breakpoint
CREATE POLICY "subjects_tenant_select" ON "public"."subjects" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "subjects_tenant_insert" ON "public"."subjects";
--> statement-breakpoint
CREATE POLICY "subjects_tenant_insert" ON "public"."subjects" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "subjects_tenant_update" ON "public"."subjects";
--> statement-breakpoint
CREATE POLICY "subjects_tenant_update" ON "public"."subjects" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "subjects_tenant_delete" ON "public"."subjects";
--> statement-breakpoint
CREATE POLICY "subjects_tenant_delete" ON "public"."subjects" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
ALTER TABLE "public"."teaching_assignments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "teaching_assignments_tenant_select" ON "public"."teaching_assignments";
--> statement-breakpoint
CREATE POLICY "teaching_assignments_tenant_select" ON "public"."teaching_assignments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "teaching_assignments_tenant_insert" ON "public"."teaching_assignments";
--> statement-breakpoint
CREATE POLICY "teaching_assignments_tenant_insert" ON "public"."teaching_assignments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "teaching_assignments_tenant_update" ON "public"."teaching_assignments";
--> statement-breakpoint
CREATE POLICY "teaching_assignments_tenant_update" ON "public"."teaching_assignments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"()) WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());
--> statement-breakpoint
DROP POLICY IF EXISTS "teaching_assignments_tenant_delete" ON "public"."teaching_assignments";
--> statement-breakpoint
CREATE POLICY "teaching_assignments_tenant_delete" ON "public"."teaching_assignments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("institution_id" = "app_security"."validated_membership_institution"());
