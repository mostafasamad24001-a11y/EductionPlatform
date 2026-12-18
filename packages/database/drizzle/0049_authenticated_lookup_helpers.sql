-- 0049 — Narrow helpers for authenticated backend lookups
--
-- These helpers preserve the existing backend authorization decisions while
-- keeping global identity, authorization-catalog, and platform tables out of
-- the restricted role's direct table grants. Every caller is bound to the
-- transaction-local, verifier-produced request claims.
CREATE OR REPLACE FUNCTION "app_security"."request_my_institutions"()
RETURNS TABLE (
  "mapped_application_user_id" uuid,
  "institution_id" uuid,
  "institution_name" text,
  "institution_slug" text,
  "institution_status" text,
  "membership_id" uuid,
  "membership_status" text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  select
    "user_map"."application_user_id",
    "i"."id",
    "i"."name",
    "i"."slug",
    "i"."status",
    "m"."id",
    "m"."status"
  from (
    select "app_security"."application_user_id"() as "application_user_id"
    where "app_security"."request_role"() = 'authenticated'
      and (
        "app_security"."session_request_role"() is null
        or "app_security"."session_request_role"() = 'authenticated'
      )
  ) as "user_map"
  inner join "public"."institution_memberships" as "m"
    on "m"."user_id" = "user_map"."application_user_id"
  inner join "public"."institutions" as "i"
    on "i"."id" = "m"."institution_id";
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."request_my_institutions"()
  FROM PUBLIC;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."request_membership_authorization"(
  "requested_membership_id" uuid
)
RETURNS TABLE (
  "role_key" text,
  "permission_key" text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  select
    "role"."key",
    "permission"."key"
  from "public"."membership_roles" as "membership_role"
  inner join "public"."roles" as "role"
    on "role"."id" = "membership_role"."role_id"
  inner join "public"."role_permissions" as "role_permission"
    on "role_permission"."role_id" = "role"."id"
  inner join "public"."permissions" as "permission"
    on "permission"."id" = "role_permission"."permission_id"
  where "membership_role"."membership_id" = "requested_membership_id"
    and "requested_membership_id" =
      "app_security"."membership_id"()
    and "app_security"."validated_membership_institution"() is not null
    and "app_security"."application_user_id"() is not null;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."request_membership_authorization"(uuid)
  FROM PUBLIC;
