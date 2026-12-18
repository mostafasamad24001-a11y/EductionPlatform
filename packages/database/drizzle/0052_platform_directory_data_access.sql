-- 0052 — Operation-specific access for remaining platform directories.
--
-- Every platform-wide operation requires the request-bound active platform
-- administrator and is implemented as a fixed statement with bound inputs.
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_count"(
  "requested_status" text,
  "requested_search" text
)
RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "result" bigint;
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_status" IS NOT NULL
     AND "requested_status" NOT IN ('active', 'suspended', 'archived') THEN
    RAISE EXCEPTION 'invalid institution status' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO "result"
    FROM "public"."institutions" AS "institution"
   WHERE ("requested_status" IS NULL OR "institution"."status" = "requested_status")
     AND (
       NULLIF(btrim("requested_search"), '') IS NULL
       OR strpos(lower("institution"."name"), lower(btrim("requested_search"))) > 0
       OR strpos(lower("institution"."slug"), lower(btrim("requested_search"))) > 0
     );
  RETURN "result";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_page"(
  "requested_status" text,
  "requested_search" text,
  "requested_sort_by" text,
  "requested_sort_direction" text,
  "row_limit" integer,
  "row_offset" integer
)
RETURNS TABLE (
  "id" uuid, "name" text, "slug" text, "status" text,
  "default_language" text, "timezone" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  "config_ready" boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_status" IS NOT NULL
     AND "requested_status" NOT IN ('active', 'suspended', 'archived') THEN
    RAISE EXCEPTION 'invalid institution status' USING ERRCODE = '22023';
  END IF;
   IF "requested_sort_by" IS NULL
      OR "requested_sort_by" NOT IN ('name', 'slug', 'status', 'createdAt', 'updatedAt')
      OR "requested_sort_direction" IS NULL
      OR "requested_sort_direction" NOT IN ('asc', 'desc')
     OR "row_limit" IS NULL OR "row_limit" < 1 OR "row_limit" > 100
     OR "row_offset" IS NULL OR "row_offset" < 0 THEN
    RAISE EXCEPTION 'invalid institution page arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT "institution"."id", "institution"."name", "institution"."slug",
           "institution"."status"::text, "institution"."default_language"::text,
           "institution"."timezone", "institution"."created_at",
           "institution"."updated_at", ("config"."institution_id" IS NOT NULL)
      FROM "public"."institutions" AS "institution"
      LEFT JOIN "public"."institution_configs" AS "config"
        ON "config"."institution_id" = "institution"."id"
     WHERE ("requested_status" IS NULL OR "institution"."status" = "requested_status")
       AND (
         NULLIF(btrim("requested_search"), '') IS NULL
         OR strpos(lower("institution"."name"), lower(btrim("requested_search"))) > 0
         OR strpos(lower("institution"."slug"), lower(btrim("requested_search"))) > 0
       )
     ORDER BY
       CASE WHEN "requested_sort_by" = 'name' THEN 0
            WHEN "requested_sort_by" = 'slug' THEN 1
            WHEN "requested_sort_by" = 'status' THEN 2
            WHEN "requested_sort_by" = 'createdAt' THEN 3 ELSE 4 END,
       CASE WHEN "requested_sort_by" = 'name' AND "requested_sort_direction" = 'asc' THEN "institution"."name" END ASC,
       CASE WHEN "requested_sort_by" = 'name' AND "requested_sort_direction" = 'desc' THEN "institution"."name" END DESC,
       CASE WHEN "requested_sort_by" = 'slug' AND "requested_sort_direction" = 'asc' THEN "institution"."slug" END ASC,
       CASE WHEN "requested_sort_by" = 'slug' AND "requested_sort_direction" = 'desc' THEN "institution"."slug" END DESC,
       CASE WHEN "requested_sort_by" = 'status' AND "requested_sort_direction" = 'asc' THEN "institution"."status" END ASC,
       CASE WHEN "requested_sort_by" = 'status' AND "requested_sort_direction" = 'desc' THEN "institution"."status" END DESC,
       CASE WHEN "requested_sort_by" = 'createdAt' AND "requested_sort_direction" = 'asc' THEN "institution"."created_at" END ASC,
       CASE WHEN "requested_sort_by" = 'createdAt' AND "requested_sort_direction" = 'desc' THEN "institution"."created_at" END DESC,
       CASE WHEN "requested_sort_by" = 'updatedAt' AND "requested_sort_direction" = 'asc' THEN "institution"."updated_at" END ASC,
       CASE WHEN "requested_sort_by" = 'updatedAt' AND "requested_sort_direction" = 'desc' THEN "institution"."updated_at" END DESC,
       CASE WHEN "requested_sort_direction" = 'asc' THEN "institution"."id" END ASC,
       CASE WHEN "requested_sort_direction" = 'desc' THEN "institution"."id" END DESC
     LIMIT "row_limit" OFFSET "row_offset";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_find"("requested_id" uuid)
RETURNS TABLE (
  "id" uuid, "name" text, "slug" text, "status" text,
  "default_language" text, "timezone" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  "config_ready" boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "institution"."id", "institution"."name", "institution"."slug",
           "institution"."status"::text, "institution"."default_language"::text,
           "institution"."timezone", "institution"."created_at",
           "institution"."updated_at", ("config"."institution_id" IS NOT NULL)
      FROM "public"."institutions" AS "institution"
      LEFT JOIN "public"."institution_configs" AS "config"
        ON "config"."institution_id" = "institution"."id"
     WHERE "institution"."id" = "requested_id" LIMIT 1;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_has_config"("requested_id" uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN EXISTS (
    SELECT 1 FROM "public"."institution_configs" AS "config"
     WHERE "config"."institution_id" = "requested_id"
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_create"(
  "requested_name" text, "requested_slug" text,
  "requested_default_language" text, "requested_timezone" text
)
RETURNS TABLE (
  "id" uuid, "name" text, "slug" text, "status" text,
  "default_language" text, "timezone" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_name" IS NULL OR "requested_slug" IS NULL
      OR "requested_default_language" IS NULL
      OR "requested_default_language" NOT IN ('en', 'ar')
     OR "requested_timezone" IS NULL THEN
    RAISE EXCEPTION 'invalid institution create arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    INSERT INTO "public"."institutions" (
      "name", "slug", "default_language", "timezone"
    )
    VALUES (
      "requested_name", "requested_slug",
      "requested_default_language", "requested_timezone"
    )
    RETURNING "institutions"."id", "institutions"."name",
              "institutions"."slug", "institutions"."status"::text,
              "institutions"."default_language"::text, "institutions"."timezone",
              "institutions"."created_at", "institutions"."updated_at";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_find_for_update"("requested_id" uuid)
RETURNS TABLE (
  "id" uuid, "name" text, "slug" text, "status" text,
  "default_language" text, "timezone" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "institution"."id", "institution"."name", "institution"."slug",
           "institution"."status"::text, "institution"."default_language"::text,
           "institution"."timezone", "institution"."created_at",
           "institution"."updated_at"
      FROM "public"."institutions" AS "institution"
     WHERE "institution"."id" = "requested_id" LIMIT 1 FOR UPDATE;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_transition"(
  "requested_id" uuid, "expected_status" text, "target_status" text,
  "changed_at" timestamp with time zone
)
RETURNS TABLE (
  "id" uuid, "name" text, "slug" text, "status" text,
  "default_language" text, "timezone" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF NOT (
    ("expected_status" = 'active' AND "target_status" IN ('suspended', 'archived'))
    OR ("expected_status" = 'suspended' AND "target_status" IN ('active', 'archived'))
  ) THEN
    RAISE EXCEPTION 'invalid institution status transition' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    UPDATE "public"."institutions" AS "institution"
       SET "status" = "target_status", "updated_at" = "changed_at"
     WHERE "institution"."id" = "requested_id"
       AND "institution"."status" = "expected_status"
     RETURNING "institution"."id", "institution"."name", "institution"."slug",
               "institution"."status"::text, "institution"."default_language"::text,
               "institution"."timezone", "institution"."created_at",
               "institution"."updated_at";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_institution_audit_append"(
  "requested_institution_id" uuid,
  "requested_administrator_id" uuid,
  "requested_actor_display_name" text,
  "requested_action" text,
  "requested_target_id" uuid,
  "requested_target_label" text,
  "requested_metadata" jsonb
)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  "current_administrator_id" uuid;
  "inserted_id" uuid;
BEGIN
  "current_administrator_id" := "app_security"."require_active_platform_admin"();
  IF "requested_administrator_id" IS DISTINCT FROM "current_administrator_id"
     OR "requested_institution_id" IS DISTINCT FROM "requested_target_id"
     OR "requested_action" NOT IN (
       'institution.create', 'institution.suspended',
       'institution.reactivated', 'institution.archived'
     )
     OR "requested_target_label" IS NULL
     OR char_length("requested_target_label") > 255
     OR char_length(coalesce("requested_actor_display_name", '')) > 1000
     OR ("requested_metadata" IS NOT NULL
         AND jsonb_typeof("requested_metadata") <> 'object') THEN
    RAISE EXCEPTION 'invalid platform institution audit event' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM jsonb_object_keys(coalesce("requested_metadata", '{}'::jsonb)) AS "keys"("key")
     WHERE "keys"."key" NOT IN ('reason', 'previousStatus', 'newStatus')
  ) THEN
    RAISE EXCEPTION 'unsupported platform institution audit metadata' USING ERRCODE = '22023';
  END IF;
  INSERT INTO "public"."audit_logs" (
    "institution_id", "actor_membership_id", "actor_platform_administrator_id",
    "actor_display_name", "actor_roles", "action", "target_entity",
    "target_entity_id", "target_label", "metadata"
  )
  VALUES (
    "requested_institution_id", NULL, "current_administrator_id",
    "requested_actor_display_name", ARRAY['platform_administrator']::text[],
    "requested_action", 'institution', "requested_target_id",
    "requested_target_label", NULLIF("requested_metadata", '{}'::jsonb)
  )
  RETURNING "audit_logs"."id" INTO "inserted_id";
  RETURN "inserted_id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_user_count"(
  "requested_status" text, "requested_search" text
)
RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "result" bigint;
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_status" IS NOT NULL
     AND "requested_status" NOT IN ('invited', 'active', 'suspended', 'deactivated') THEN
    RAISE EXCEPTION 'invalid application user status' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO "result"
    FROM "public"."application_users" AS "application_user"
   WHERE ("requested_status" IS NULL OR "application_user"."status" = "requested_status")
     AND (
       NULLIF(btrim("requested_search"), '') IS NULL
       OR strpos(lower("application_user"."email"), lower(btrim("requested_search"))) > 0
       OR strpos(lower(coalesce("application_user"."display_name", '')), lower(btrim("requested_search"))) > 0
       OR strpos(lower(coalesce("application_user"."first_name", '')), lower(btrim("requested_search"))) > 0
       OR strpos(lower(coalesce("application_user"."last_name", '')), lower(btrim("requested_search"))) > 0
     );
  RETURN "result";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_user_page"(
  "requested_status" text,
  "requested_search" text,
  "requested_sort_by" text,
  "requested_sort_direction" text,
  "row_limit" integer,
  "row_offset" integer
)
RETURNS TABLE (
  "id" uuid, "email" text, "display_name" text, "status" text,
  "preferred_language" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_status" IS NOT NULL
     AND "requested_status" NOT IN ('invited', 'active', 'suspended', 'deactivated') THEN
    RAISE EXCEPTION 'invalid application user status' USING ERRCODE = '22023';
  END IF;
   IF "requested_sort_by" IS NULL
      OR "requested_sort_by" NOT IN ('email', 'displayName', 'status', 'createdAt', 'updatedAt')
      OR "requested_sort_direction" IS NULL
      OR "requested_sort_direction" NOT IN ('asc', 'desc')
     OR "row_limit" IS NULL OR "row_limit" < 1 OR "row_limit" > 100
     OR "row_offset" IS NULL OR "row_offset" < 0 THEN
    RAISE EXCEPTION 'invalid platform user page arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT "application_user"."id", "application_user"."email",
           "application_user"."display_name", "application_user"."status"::text,
           "application_user"."preferred_language", "application_user"."created_at",
           "application_user"."updated_at"
      FROM "public"."application_users" AS "application_user"
     WHERE ("requested_status" IS NULL OR "application_user"."status" = "requested_status")
       AND (
         NULLIF(btrim("requested_search"), '') IS NULL
         OR strpos(lower("application_user"."email"), lower(btrim("requested_search"))) > 0
         OR strpos(lower(coalesce("application_user"."display_name", '')), lower(btrim("requested_search"))) > 0
         OR strpos(lower(coalesce("application_user"."first_name", '')), lower(btrim("requested_search"))) > 0
         OR strpos(lower(coalesce("application_user"."last_name", '')), lower(btrim("requested_search"))) > 0
       )
     ORDER BY
       CASE WHEN "requested_sort_by" = 'email' THEN 0
            WHEN "requested_sort_by" = 'displayName' THEN 1
            WHEN "requested_sort_by" = 'status' THEN 2
            WHEN "requested_sort_by" = 'createdAt' THEN 3 ELSE 4 END,
       CASE WHEN "requested_sort_by" = 'email' AND "requested_sort_direction" = 'asc' THEN "application_user"."email" END ASC,
       CASE WHEN "requested_sort_by" = 'email' AND "requested_sort_direction" = 'desc' THEN "application_user"."email" END DESC,
       CASE WHEN "requested_sort_by" = 'displayName' AND "requested_sort_direction" = 'asc' THEN "application_user"."display_name" END ASC,
       CASE WHEN "requested_sort_by" = 'displayName' AND "requested_sort_direction" = 'desc' THEN "application_user"."display_name" END DESC,
       CASE WHEN "requested_sort_by" = 'status' AND "requested_sort_direction" = 'asc' THEN "application_user"."status" END ASC,
       CASE WHEN "requested_sort_by" = 'status' AND "requested_sort_direction" = 'desc' THEN "application_user"."status" END DESC,
       CASE WHEN "requested_sort_by" = 'createdAt' AND "requested_sort_direction" = 'asc' THEN "application_user"."created_at" END ASC,
       CASE WHEN "requested_sort_by" = 'createdAt' AND "requested_sort_direction" = 'desc' THEN "application_user"."created_at" END DESC,
       CASE WHEN "requested_sort_by" = 'updatedAt' AND "requested_sort_direction" = 'asc' THEN "application_user"."updated_at" END ASC,
       CASE WHEN "requested_sort_by" = 'updatedAt' AND "requested_sort_direction" = 'desc' THEN "application_user"."updated_at" END DESC,
       CASE WHEN "requested_sort_direction" = 'asc' THEN "application_user"."id" END ASC,
       CASE WHEN "requested_sort_direction" = 'desc' THEN "application_user"."id" END DESC
     LIMIT "row_limit" OFFSET "row_offset";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_user_find"("requested_user_id" uuid)
RETURNS TABLE (
  "id" uuid, "email" text, "display_name" text, "status" text,
  "preferred_language" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "application_user"."id", "application_user"."email",
           "application_user"."display_name", "application_user"."status"::text,
           "application_user"."preferred_language", "application_user"."created_at",
           "application_user"."updated_at"
      FROM "public"."application_users" AS "application_user"
     WHERE "application_user"."id" = "requested_user_id" LIMIT 1;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_user_membership_counts"(
  "requested_user_ids" uuid[]
)
RETURNS TABLE ("user_id" uuid, "total" bigint, "active" bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_user_ids" IS NULL OR cardinality("requested_user_ids") > 100 THEN
    RAISE EXCEPTION 'invalid user membership-count batch' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT "membership"."user_id", count(*) AS "total",
           count(*) FILTER (WHERE "membership"."status" = 'active') AS "active"
      FROM "public"."institution_memberships" AS "membership"
     WHERE "membership"."user_id" = ANY ("requested_user_ids")
     GROUP BY "membership"."user_id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_user_memberships"(
  "requested_user_id" uuid
)
RETURNS TABLE (
  "membership_id" uuid, "status" text,
  "joined_at" timestamp with time zone,
  "institution_id" uuid, "institution_name" text,
  "institution_slug" text, "institution_status" text, "roles" text[]
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "membership"."id", "membership"."status"::text,
           "membership"."joined_at", "institution"."id", "institution"."name",
           "institution"."slug", "institution"."status"::text,
           coalesce(
             array_agg(DISTINCT "role"."key" ORDER BY "role"."key")
               FILTER (WHERE "role"."key" IS NOT NULL),
             ARRAY[]::text[]
           )
      FROM "public"."institution_memberships" AS "membership"
      INNER JOIN "public"."institutions" AS "institution"
        ON "institution"."id" = "membership"."institution_id"
      LEFT JOIN "public"."membership_roles" AS "membership_role"
        ON "membership_role"."membership_id" = "membership"."id"
      LEFT JOIN "public"."roles" AS "role"
        ON "role"."id" = "membership_role"."role_id"
     WHERE "membership"."user_id" = "requested_user_id"
     GROUP BY "membership"."id", "membership"."status", "membership"."joined_at",
              "institution"."id", "institution"."name", "institution"."slug",
              "institution"."status"
     ORDER BY "institution"."name", "membership"."id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_audit_count"(
  "requested_scope" text,
  "requested_institution_id" uuid,
  "requested_actor_user_id" uuid,
  "requested_action" text,
  "requested_target_entity" text,
  "requested_target_id" uuid,
  "requested_from" timestamp with time zone,
  "requested_to" timestamp with time zone
)
RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "result" bigint;
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_scope" IS NOT NULL AND "requested_scope" NOT IN ('tenant', 'platform') THEN
    RAISE EXCEPTION 'invalid audit scope' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO "result"
    FROM "public"."audit_logs" AS "audit"
   WHERE ("requested_scope" IS NULL
          OR ("requested_scope" = 'platform' AND "audit"."actor_platform_administrator_id" IS NOT NULL)
          OR ("requested_scope" = 'tenant' AND "audit"."actor_platform_administrator_id" IS NULL))
     AND ("requested_institution_id" IS NULL OR "audit"."institution_id" = "requested_institution_id")
     AND ("requested_action" IS NULL OR "audit"."action" = "requested_action")
     AND ("requested_target_entity" IS NULL OR "audit"."target_entity" = "requested_target_entity")
     AND ("requested_target_id" IS NULL OR "audit"."target_entity_id" = "requested_target_id")
     AND ("requested_from" IS NULL OR "audit"."created_at" >= "requested_from")
     AND ("requested_to" IS NULL OR "audit"."created_at" <= "requested_to")
     AND (
       "requested_actor_user_id" IS NULL
       OR EXISTS (
         SELECT 1 FROM "public"."institution_memberships" AS "membership"
          WHERE "membership"."id" = "audit"."actor_membership_id"
            AND "membership"."user_id" = "requested_actor_user_id"
       )
       OR EXISTS (
         SELECT 1 FROM "public"."platform_administrators" AS "administrator"
          WHERE "administrator"."id" = "audit"."actor_platform_administrator_id"
            AND "administrator"."user_id" = "requested_actor_user_id"
       )
     );
  RETURN "result";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_audit_page"(
  "requested_scope" text,
  "requested_institution_id" uuid,
  "requested_actor_user_id" uuid,
  "requested_action" text,
  "requested_target_entity" text,
  "requested_target_id" uuid,
  "requested_from" timestamp with time zone,
  "requested_to" timestamp with time zone,
  "requested_sort_direction" text,
  "row_limit" integer,
  "row_offset" integer
)
RETURNS TABLE (
  "id" uuid, "occurred_at" timestamp with time zone, "action" text,
  "institution_id" uuid, "institution_name" text,
  "actor_membership_id" uuid, "actor_platform_administrator_id" uuid,
  "actor_display_name" text, "actor_roles" text[], "actor_user_id" uuid,
  "target_entity" text, "target_entity_id" uuid, "target_label" text,
  "metadata" jsonb
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF ("requested_scope" IS NOT NULL AND "requested_scope" NOT IN ('tenant', 'platform'))
      OR "requested_sort_direction" IS NULL
      OR "requested_sort_direction" NOT IN ('asc', 'desc')
     OR "row_limit" IS NULL OR "row_limit" < 1 OR "row_limit" > 200
     OR "row_offset" IS NULL OR "row_offset" < 0 THEN
    RAISE EXCEPTION 'invalid audit page arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT "audit"."id", "audit"."created_at", "audit"."action"::text,
           "audit"."institution_id", "institution"."name",
           "audit"."actor_membership_id",
           "audit"."actor_platform_administrator_id",
           "audit"."actor_display_name", "audit"."actor_roles",
           coalesce("membership"."user_id", "administrator"."user_id"),
           "audit"."target_entity"::text, "audit"."target_entity_id",
           "audit"."target_label"::text, "audit"."metadata"
      FROM "public"."audit_logs" AS "audit"
      INNER JOIN "public"."institutions" AS "institution"
        ON "institution"."id" = "audit"."institution_id"
      LEFT JOIN "public"."institution_memberships" AS "membership"
        ON "membership"."id" = "audit"."actor_membership_id"
      LEFT JOIN "public"."platform_administrators" AS "administrator"
        ON "administrator"."id" = "audit"."actor_platform_administrator_id"
     WHERE ("requested_scope" IS NULL
            OR ("requested_scope" = 'platform' AND "audit"."actor_platform_administrator_id" IS NOT NULL)
            OR ("requested_scope" = 'tenant' AND "audit"."actor_platform_administrator_id" IS NULL))
       AND ("requested_institution_id" IS NULL OR "audit"."institution_id" = "requested_institution_id")
       AND ("requested_action" IS NULL OR "audit"."action" = "requested_action")
       AND ("requested_target_entity" IS NULL OR "audit"."target_entity" = "requested_target_entity")
       AND ("requested_target_id" IS NULL OR "audit"."target_entity_id" = "requested_target_id")
       AND ("requested_from" IS NULL OR "audit"."created_at" >= "requested_from")
       AND ("requested_to" IS NULL OR "audit"."created_at" <= "requested_to")
       AND (
         "requested_actor_user_id" IS NULL
         OR "membership"."user_id" = "requested_actor_user_id"
         OR "administrator"."user_id" = "requested_actor_user_id"
       )
     ORDER BY
       CASE WHEN "requested_sort_direction" = 'asc' THEN "audit"."created_at" END ASC,
       CASE WHEN "requested_sort_direction" = 'desc' THEN "audit"."created_at" END DESC,
       CASE WHEN "requested_sort_direction" = 'asc' THEN "audit"."id" END ASC,
       CASE WHEN "requested_sort_direction" = 'desc' THEN "audit"."id" END DESC
     LIMIT "row_limit" OFFSET "row_offset";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_audit_find"("requested_audit_id" uuid)
RETURNS TABLE (
  "id" uuid, "occurred_at" timestamp with time zone, "action" text,
  "institution_id" uuid, "institution_name" text,
  "actor_membership_id" uuid, "actor_platform_administrator_id" uuid,
  "actor_display_name" text, "actor_roles" text[], "actor_user_id" uuid,
  "target_entity" text, "target_entity_id" uuid, "target_label" text,
  "metadata" jsonb
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "audit"."id", "audit"."created_at", "audit"."action"::text,
           "audit"."institution_id", "institution"."name",
           "audit"."actor_membership_id",
           "audit"."actor_platform_administrator_id",
           "audit"."actor_display_name", "audit"."actor_roles",
           coalesce("membership"."user_id", "administrator"."user_id"),
           "audit"."target_entity"::text, "audit"."target_entity_id",
           "audit"."target_label"::text, "audit"."metadata"
      FROM "public"."audit_logs" AS "audit"
      INNER JOIN "public"."institutions" AS "institution"
        ON "institution"."id" = "audit"."institution_id"
      LEFT JOIN "public"."institution_memberships" AS "membership"
        ON "membership"."id" = "audit"."actor_membership_id"
      LEFT JOIN "public"."platform_administrators" AS "administrator"
        ON "administrator"."id" = "audit"."actor_platform_administrator_id"
     WHERE "audit"."id" = "requested_audit_id" LIMIT 1;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_count"(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_page"(text, text, text, text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_find"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_has_config"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_create"(text, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_find_for_update"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_transition"(uuid, text, text, timestamp with time zone) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_institution_audit_append"(uuid, uuid, text, text, uuid, text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_user_count"(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_user_page"(text, text, text, text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_user_find"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_user_membership_counts"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_user_memberships"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_audit_count"(text, uuid, uuid, text, text, uuid, timestamp with time zone, timestamp with time zone) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_audit_page"(text, uuid, uuid, text, text, uuid, timestamp with time zone, timestamp with time zone, text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_audit_find"(uuid) FROM PUBLIC;
