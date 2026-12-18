-- 0048 — Trusted API tenant-context resolution
--
-- This narrow SECURITY DEFINER lookup is called only after the API has
-- verified the bearer token and stored minimized claims transaction-locally.
-- It returns institution metadata only when the mapped application user has a
-- membership in the requested institution. It does not accept a user ID as
-- authority and never grants tenant access by itself; the API's subsequent
-- transaction-local context is still checked by validated_membership_institution().
--
-- EXECUTE is deliberately not granted to PUBLIC. The runtime grant
-- provisioner grants this exact function to the restricted API role.
CREATE OR REPLACE FUNCTION "app_security"."request_tenant_context"(
  "requested_institution_id" uuid,
  "requested_membership_id" uuid DEFAULT NULL
)
RETURNS TABLE (
  "institution_id" uuid,
  "institution_name" text,
  "institution_slug" text,
  "institution_status" text,
  "membership_id" uuid,
  "membership_status" text,
  "enabled_features" text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  select
    "i"."id",
    "i"."name",
    "i"."slug",
    "i"."status",
    "m"."id",
    "m"."status",
    coalesce(
      "ic"."enabled_features",
      ARRAY['announcements', 'reports', 'content']::text[]
    )
  from "public"."institution_memberships" as "m"
  inner join "public"."institutions" as "i"
    on "i"."id" = "m"."institution_id"
  left join "public"."institution_configs" as "ic"
    on "ic"."institution_id" = "i"."id"
  where "app_security"."request_role"() = 'authenticated'
    and (
      "app_security"."session_request_role"() is null
      or "app_security"."session_request_role"() = 'authenticated'
    )
    and "m"."user_id" = "app_security"."application_user_id"()
    and "m"."institution_id" = "requested_institution_id"
    and (
      "requested_membership_id" is null
      or "m"."id" = "requested_membership_id"
    )
  limit 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."request_tenant_context"(uuid, uuid)
  FROM PUBLIC;
