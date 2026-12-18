-- 0056 Prompt 16: trusted claim bridge integration + least-privilege hardening.
--
-- No historical migration is rewritten. This forward-only migration:
--   * makes the intentional deny-all states explicit for backend-only tables,
--   * keeps app_security.request_tenant_context() SECURITY DEFINER reads working
--     for active membership validation without granting direct table access,
--   * preserves application-level authorization; RLS remains defense-in-depth.
--
-- Trusted tenant context is still established only by the trusted claim bridge
-- re-validating active user + active institution + active membership and then
-- marking app_security.tenant_source='validated'. This migration does not grant
-- any new table/role privileges and does not weaken any policy.

-- F-03: institutions is backend-only; restricted roles must use
-- app_security.request_tenant_context() instead of direct table reads.
ALTER TABLE "public"."institutions" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "institutions_deny_all" ON "public"."institutions";
CREATE POLICY "institutions_deny_all" ON "public"."institutions"
  AS PERMISSIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."institutions"
  FROM PUBLIC, "education_platform_authenticated", "education_platform_anon";
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."institutions"
  FROM "education_platform_restricted";

-- F-04: platform administration is backend-only; no tenant/request role gets
-- direct row access or mutation. Platform authorization plane remains separate.
ALTER TABLE "public"."platform_administrators" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "platform_administrators_deny_all" ON "public"."platform_administrators";
CREATE POLICY "platform_administrators_deny_all" ON "public"."platform_administrators"
  AS PERMISSIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."platform_administrators"
  FROM PUBLIC, "education_platform_authenticated", "education_platform_anon";
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."platform_administrators"
  FROM "education_platform_restricted";

-- F-15: preserve no direct SELECT on backend-only tables for restricted runtime.
REVOKE SELECT ON TABLE "public"."institutions" FROM "education_platform_runtime";
REVOKE SELECT ON TABLE "public"."platform_administrators" FROM "education_platform_runtime";

-- F-16: RLS-disabled system catalogs are not a security boundary; protect them
-- by absent privilege and, where supported, explicit deny-all RLS for request
-- roles. Owner/migrator remain able to perform controlled catalog operations.
ALTER TABLE "public"."roles" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "roles_deny_all" ON "public"."roles";
CREATE POLICY "roles_deny_all" ON "public"."roles"
  AS PERMISSIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."roles"
  FROM PUBLIC, "education_platform_authenticated", "education_platform_anon", "education_platform_restricted";

ALTER TABLE "public"."permissions" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "permissions_deny_all" ON "public"."permissions";
CREATE POLICY "permissions_deny_all" ON "public"."permissions"
  AS PERMISSIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."permissions"
  FROM PUBLIC, "education_platform_authenticated", "education_platform_anon", "education_platform_restricted";

ALTER TABLE "public"."role_permissions" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "role_permissions_deny_all" ON "public"."role_permissions";
CREATE POLICY "role_permissions_deny_all" ON "public"."role_permissions"
  AS PERMISSIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."role_permissions"
  FROM PUBLIC, "education_platform_authenticated", "education_platform_anon", "education_platform_restricted";
