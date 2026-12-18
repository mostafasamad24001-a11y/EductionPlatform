-- 0023 — Row-Level Security for TRANSITIVE_TENANT registry tables
--
-- Registry: packages/database/src/security/tenant-ownership.ts
--   TRANSITIVE_TENANT (2 of 45 tables):
--     - invitations      chain: membership_id -> institution_memberships (FK, RESTRICT)
--                        also:  created_by_membership_id -> institution_memberships (FK, RESTRICT)
--     - membership_roles chain: membership_id -> institution_memberships (FK, CASCADE)
--                        (role_id -> roles is a SYSTEM_CATALOG edge, not a tenant path)
--
-- Scope rules (mirrors 0022 for the 37 DIRECT_TENANT tables):
--   * ENABLE ROW LEVEL SECURITY, never FORCE (table owner must keep full access).
--   * Four deterministic policies per table: <table>_tenant_{select,insert,update,delete},
--     AS PERMISSIVE FOR <op> TO PUBLIC; USING for select/update/delete, WITH CHECK for
--     insert/update, identical expression on both sides of UPDATE.
--   * No platform-admin bypass, no RBAC in policy expressions.
--
-- Ownership expression — fail closed, never resolves to institution UUIDs in policies:
--   * membership_roles: app_security.owns_membership(membership_id)
--   * invitations: BOTH paths must belong to the current tenant
--       owns_membership(membership_id) AND owns_membership(created_by_membership_id)
--     The two membership FKs are independent (no composite FK enforces same-institution),
--     so ambiguity is resolved explicitly (tenant-ownership registry rule): requiring both
--     paths keeps every mixed-tenant invitation invisible to every tenant and blocked on
--     INSERT/UPDATE (WITH CHECK), instead of leaking via either single-path predicate.
--
-- Recursion analysis (no cycle):
--   invitations/membership_roles policy
--     -> app_security.owns_membership (SECURITY DEFINER, owner postgres)
--          -> institution_memberships (RLS present but not FORCEd, owner bypasses)
--          -> app_security.validated_membership_institution (SECURITY DEFINER, invoker GUCs only)
--   No policy expression on any table in the graph references invitations or membership_roles.
--
-- Helper hardening: SQL (no dynamic SQL), STABLE, SECURITY DEFINER,
-- SET search_path = pg_catalog, pg_temp, fully qualified relations,
-- returns false (never NULL=true) for NULL/foreign/invalid-context input.
-- GRANT EXECUTE TO PUBLIC: policy expressions execute with the querying role's privileges.
--
-- Indexes: policy probes institution_memberships by primary key (id) only — covered by
-- institution_memberships_pkey. No speculative indexes added.
CREATE OR REPLACE FUNCTION "app_security"."owns_membership"("p_membership_id" uuid) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  select exists (
    select 1
    from "public"."institution_memberships" as "m"
    where "m"."id" = "p_membership_id"
      and "m"."institution_id" = "app_security"."validated_membership_institution"()
  );
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "app_security"."owns_membership"(uuid) TO PUBLIC;
--> statement-breakpoint
ALTER TABLE "public"."invitations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "invitations_tenant_select" ON "public"."invitations";
--> statement-breakpoint
CREATE POLICY "invitations_tenant_select" ON "public"."invitations" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("app_security"."owns_membership"("membership_id") AND "app_security"."owns_membership"("created_by_membership_id"));
--> statement-breakpoint
DROP POLICY IF EXISTS "invitations_tenant_insert" ON "public"."invitations";
--> statement-breakpoint
CREATE POLICY "invitations_tenant_insert" ON "public"."invitations" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("app_security"."owns_membership"("membership_id") AND "app_security"."owns_membership"("created_by_membership_id"));
--> statement-breakpoint
DROP POLICY IF EXISTS "invitations_tenant_update" ON "public"."invitations";
--> statement-breakpoint
CREATE POLICY "invitations_tenant_update" ON "public"."invitations" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("app_security"."owns_membership"("membership_id") AND "app_security"."owns_membership"("created_by_membership_id")) WITH CHECK ("app_security"."owns_membership"("membership_id") AND "app_security"."owns_membership"("created_by_membership_id"));
--> statement-breakpoint
DROP POLICY IF EXISTS "invitations_tenant_delete" ON "public"."invitations";
--> statement-breakpoint
CREATE POLICY "invitations_tenant_delete" ON "public"."invitations" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("app_security"."owns_membership"("membership_id") AND "app_security"."owns_membership"("created_by_membership_id"));
--> statement-breakpoint
ALTER TABLE "public"."membership_roles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "membership_roles_tenant_select" ON "public"."membership_roles";
--> statement-breakpoint
CREATE POLICY "membership_roles_tenant_select" ON "public"."membership_roles" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("app_security"."owns_membership"("membership_id"));
--> statement-breakpoint
DROP POLICY IF EXISTS "membership_roles_tenant_insert" ON "public"."membership_roles";
--> statement-breakpoint
CREATE POLICY "membership_roles_tenant_insert" ON "public"."membership_roles" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ("app_security"."owns_membership"("membership_id"));
--> statement-breakpoint
DROP POLICY IF EXISTS "membership_roles_tenant_update" ON "public"."membership_roles";
--> statement-breakpoint
CREATE POLICY "membership_roles_tenant_update" ON "public"."membership_roles" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ("app_security"."owns_membership"("membership_id")) WITH CHECK ("app_security"."owns_membership"("membership_id"));
--> statement-breakpoint
DROP POLICY IF EXISTS "membership_roles_tenant_delete" ON "public"."membership_roles";
--> statement-breakpoint
CREATE POLICY "membership_roles_tenant_delete" ON "public"."membership_roles" AS PERMISSIVE FOR DELETE TO PUBLIC USING ("app_security"."owns_membership"("membership_id"));
