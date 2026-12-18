-- 0050 — Resolve only the authenticated user's platform administrator row.
--
-- Global platform administration tables remain unavailable to direct runtime
-- queries. This SECURITY DEFINER helper is bound to verifier-produced claims
-- and returns no row for an anonymous or unmapped request.
CREATE OR REPLACE FUNCTION "app_security"."request_platform_admin_context"()
RETURNS TABLE (
  "mapped_application_user_id" uuid,
  "platform_administrator_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  select
    "application_user"."id",
    "platform_administrator"."id",
    "platform_administrator"."status",
    "platform_administrator"."granted_at"
  from "public"."application_users" as "application_user"
  inner join "public"."platform_administrators" as "platform_administrator"
    on "platform_administrator"."user_id" = "application_user"."id"
  where "app_security"."request_role"() = 'authenticated'
    and (
      "app_security"."session_request_role"() is null
      or "app_security"."session_request_role"() = 'authenticated'
    )
    and "application_user"."id" = "app_security"."application_user_id"()
  limit 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."request_platform_admin_context"()
  FROM PUBLIC;
