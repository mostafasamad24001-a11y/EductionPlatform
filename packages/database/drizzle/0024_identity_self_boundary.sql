-- 0024 — Identity self boundary + global exposure decisions
--
-- Exposure registry: packages/database/src/security/global-exposure.ts
-- (tenant registry: packages/database/src/security/tenant-ownership.ts)
--
-- Non-tenant tables (6 of 45) secured by this migration:
--   * application_users      IDENTITY_GLOBAL    -> SELF_ONLY / SELF_POLICY
--   * platform_administrators PLATFORM_GLOBAL   -> PLATFORM_BACKEND_ONLY / ENABLED_NO_POLICY
--   * institutions           TENANT_ROOT        -> BACKEND_ONLY / ENABLED_NO_POLICY
--   * permissions, roles, role_permissions
--                            SYSTEM_CATALOG     -> BACKEND_ONLY / DISABLED (untouched here)
--
-- Scope rules:
--   * helper app_security.self_application_user_id(): resolves the caller's own
--     application user id, fail closed. SECURITY DEFINER (owner), STABLE,
--     SET search_path = pg_catalog, pg_temp, SQL (no dynamic SQL).
--   * application_users: ENABLE ROW LEVEL SECURITY, never FORCE, and exactly ONE
--     policy: application_users_self_select, AS PERMISSIVE FOR SELECT TO PUBLIC,
--     USING (id = self_application_user_id()). No INSERT/UPDATE/DELETE policy and
--     no write privilege is ever granted (privilege layer denies writes outright).
--   * platform_administrators + institutions: ENABLE ROW LEVEL SECURITY, never
--     FORCE, ZERO permissive policies — the owner/backend keeps full access while
--     any accidental restricted grant resolves to ZERO rows instead of an
--     enumeration (belt to the revoked-privilege suspenders).
--   * catalogs (permissions/roles/role_permissions): intentionally left with RLS
--     disabled — static non-sensitive metadata protected solely by the absent
--     privilege grant (BACKEND_ONLY).
--   * No role is named (cluster provisioning lives in
--     packages/database/src/security/restricted-role.ts), no column, no index,
--     no table, no FORCE.
--
-- Self identity derivation (fail closed, never trusts a client claim alone):
--   * JWT plane (a claims source exists) is authoritative: the identity is
--     derived ONLY through the canonical mapping auth subject -> auth_user_id;
--     a locally supplied application user id is ignored unless it agrees.
--   * Local plane with BOTH parts: they must agree (row must exist with
--     auth_user_id = safe_uuid(subject)); a mismatched pair resolves to NULL.
--   * Local plane with only application user id: trusted backend/test path.
--   * Local plane with only auth subject: canonical mapping lookup.
--   * Neither / unmapped / malformed input: NULL -> zero rows.
--
-- Recursion analysis (no cycle):
--   application_users policy -> self_application_user_id (SECURITY DEFINER,
--     owner postgres bypasses the not-FORCEd RLS) -> application_users and the
--     0021 context readers (invoker, but nested under the definer owner).
--   Existing tenant policies reach application_users only through
--   validated_membership_institution (SECURITY DEFINER) -> application_user_id
--   (invoker, evaluated with the definer's owner privileges) -> no policy
--   re-entry. No policy on any other table references self_application_user_id.
--
-- GRANT EXECUTE TO PUBLIC: policy expressions execute with the querying role's
-- privileges; the function takes no arguments (cannot be aimed at another row),
-- reads only context settings, and returns at most the caller's own id.
CREATE OR REPLACE FUNCTION "app_security"."self_application_user_id"() RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  with "ctx" as (
    select "app_security"."safe_uuid"(
             nullif(btrim(current_setting('app_security.application_user_id', true)), '')
           ) as "guc_user",
           nullif(btrim(current_setting('app_security.auth_subject', true)), '') as "guc_sub"
  )
  select case
    when "app_security"."jwt_source"() is not null then (
      select "u"."id"
        from "public"."application_users" as "u"
       where "u"."auth_user_id" = "app_security"."safe_uuid"("app_security"."auth_subject"())
         and ("ctx"."guc_user" is null or "u"."id" = "ctx"."guc_user")
       limit 1
    )
    when "ctx"."guc_user" is not null and "ctx"."guc_sub" is not null then (
      select "u"."id"
        from "public"."application_users" as "u"
       where "u"."id" = "ctx"."guc_user"
         and "u"."auth_user_id" = "app_security"."safe_uuid"("ctx"."guc_sub")
       limit 1
    )
    when "ctx"."guc_user" is not null then
      "ctx"."guc_user"
    when "ctx"."guc_sub" is not null then (
      select "u"."id"
        from "public"."application_users" as "u"
       where "u"."auth_user_id" = "app_security"."safe_uuid"("ctx"."guc_sub")
       limit 1
    )
    else null
  end
  from "ctx";
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "app_security"."self_application_user_id"() TO PUBLIC;
--> statement-breakpoint
ALTER TABLE "public"."application_users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "application_users_self_select" ON "public"."application_users";
--> statement-breakpoint
CREATE POLICY "application_users_self_select" ON "public"."application_users" AS PERMISSIVE FOR SELECT TO PUBLIC USING ("id" = "app_security"."self_application_user_id"());
--> statement-breakpoint
ALTER TABLE "public"."platform_administrators" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."institutions" ENABLE ROW LEVEL SECURITY;
