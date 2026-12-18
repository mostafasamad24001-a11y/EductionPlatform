-- 0051 — Narrow database access for existing platform-administrator workflows.
--
-- These helpers replace direct runtime table access. Every operation verifies
-- the request's mapped, active platform administrator in the database. The
-- fixed statements below preserve the existing repository's filters, locks,
-- and guarded lifecycle transitions; caller input is always a bind parameter.
CREATE OR REPLACE FUNCTION "app_security"."require_active_platform_admin"()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  "administrator_id" uuid;
BEGIN
  SELECT "context"."platform_administrator_id"
    INTO "administrator_id"
    FROM "app_security"."request_platform_admin_context"() AS "context"
   WHERE "context"."status" = 'active'
   LIMIT 1;

  IF "administrator_id" IS NULL THEN
    RAISE EXCEPTION 'active platform administrator required'
      USING ERRCODE = '42501';
  END IF;
  RETURN "administrator_id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_count"(
  "requested_status" text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  "result" bigint;
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_status" IS NOT NULL
     AND "requested_status" NOT IN ('active', 'revoked') THEN
    RAISE EXCEPTION 'invalid platform administrator status'
      USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO "result"
    FROM "public"."platform_administrators" AS "administrator"
   WHERE "requested_status" IS NULL
      OR "administrator"."status" = "requested_status";
  RETURN "result";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_list"(
  "requested_status" text,
  "row_limit" integer,
  "row_offset" integer
)
RETURNS TABLE (
  "id" uuid,
  "user_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  "user_email" text,
  "user_display_name" text,
  "user_status" text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  IF "requested_status" IS NOT NULL
     AND "requested_status" NOT IN ('active', 'revoked') THEN
    RAISE EXCEPTION 'invalid platform administrator status'
      USING ERRCODE = '22023';
  END IF;
  IF "row_limit" IS NULL OR "row_limit" < 1 OR "row_limit" > 100
     OR "row_offset" IS NULL OR "row_offset" < 0 THEN
    RAISE EXCEPTION 'invalid platform administrator page bounds'
      USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT "administrator"."id",
           "administrator"."user_id",
           "administrator"."status"::text,
           "administrator"."granted_at",
           "administrator"."revoked_at",
           "administrator"."created_at",
           "administrator"."updated_at",
           "application_user"."email",
           "application_user"."display_name",
           "application_user"."status"::text
      FROM "public"."platform_administrators" AS "administrator"
      INNER JOIN "public"."application_users" AS "application_user"
        ON "application_user"."id" = "administrator"."user_id"
     WHERE "requested_status" IS NULL
        OR "administrator"."status" = "requested_status"
     ORDER BY "administrator"."granted_at" DESC, "administrator"."id" DESC
     LIMIT "row_limit" OFFSET "row_offset";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_find"(
  "requested_id" uuid
)
RETURNS TABLE (
  "id" uuid,
  "user_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  "user_email" text,
  "user_display_name" text,
  "user_status" text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "administrator"."id",
           "administrator"."user_id",
           "administrator"."status"::text,
           "administrator"."granted_at",
           "administrator"."revoked_at",
           "administrator"."created_at",
           "administrator"."updated_at",
           "application_user"."email",
           "application_user"."display_name",
           "application_user"."status"::text
      FROM "public"."platform_administrators" AS "administrator"
      INNER JOIN "public"."application_users" AS "application_user"
        ON "application_user"."id" = "administrator"."user_id"
     WHERE "administrator"."id" = "requested_id"
     LIMIT 1;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_find_by_user"(
  "requested_user_id" uuid
)
RETURNS TABLE (
  "id" uuid,
  "user_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "administrator"."id",
           "administrator"."user_id",
           "administrator"."status"::text,
           "administrator"."granted_at",
           "administrator"."revoked_at",
           "administrator"."created_at",
           "administrator"."updated_at"
      FROM "public"."platform_administrators" AS "administrator"
     WHERE "administrator"."user_id" = "requested_user_id"
     LIMIT 1;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_find_for_update"(
  "requested_id" uuid
)
RETURNS TABLE (
  "id" uuid,
  "user_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "administrator"."id",
           "administrator"."user_id",
           "administrator"."status"::text,
           "administrator"."granted_at",
           "administrator"."revoked_at",
           "administrator"."created_at",
           "administrator"."updated_at"
      FROM "public"."platform_administrators" AS "administrator"
     WHERE "administrator"."id" = "requested_id"
     LIMIT 1
     FOR UPDATE;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_lock_active_ids"()
RETURNS SETOF uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "administrator"."id"
      FROM "public"."platform_administrators" AS "administrator"
     WHERE "administrator"."status" = 'active'
     ORDER BY "administrator"."id" ASC
     FOR UPDATE;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_count_active"()
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  "result" bigint;
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  SELECT count(*) INTO "result"
    FROM "public"."platform_administrators" AS "administrator"
   WHERE "administrator"."status" = 'active';
  RETURN "result";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_user_for_share"(
  "requested_user_id" uuid
)
RETURNS TABLE ("id" uuid, "status" text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    SELECT "application_user"."id", "application_user"."status"::text
      FROM "public"."application_users" AS "application_user"
     WHERE "application_user"."id" = "requested_user_id"
     LIMIT 1
     FOR SHARE;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_insert"(
  "requested_user_id" uuid
)
RETURNS TABLE (
  "id" uuid,
  "user_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    INSERT INTO "public"."platform_administrators" (
      "user_id", "status", "revoked_at"
    )
    VALUES ("requested_user_id", 'active', NULL)
    RETURNING "platform_administrators"."id",
              "platform_administrators"."user_id",
              "platform_administrators"."status"::text,
              "platform_administrators"."granted_at",
              "platform_administrators"."revoked_at",
              "platform_administrators"."created_at",
              "platform_administrators"."updated_at";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_reactivate"(
  "requested_id" uuid,
  "changed_at" timestamp with time zone
)
RETURNS TABLE (
  "id" uuid,
  "user_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    UPDATE "public"."platform_administrators" AS "administrator"
       SET "status" = 'active',
           "granted_at" = "changed_at",
           "revoked_at" = NULL,
           "updated_at" = "changed_at"
     WHERE "administrator"."id" = "requested_id"
       AND "administrator"."status" = 'revoked'
     RETURNING "administrator"."id",
               "administrator"."user_id",
               "administrator"."status"::text,
               "administrator"."granted_at",
               "administrator"."revoked_at",
               "administrator"."created_at",
               "administrator"."updated_at";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."platform_admin_revoke"(
  "requested_id" uuid,
  "changed_at" timestamp with time zone
)
RETURNS TABLE (
  "id" uuid,
  "user_id" uuid,
  "status" text,
  "granted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."require_active_platform_admin"();
  RETURN QUERY
    UPDATE "public"."platform_administrators" AS "administrator"
       SET "status" = 'revoked',
           "revoked_at" = "changed_at",
           "updated_at" = "changed_at"
     WHERE "administrator"."id" = "requested_id"
       AND "administrator"."status" = 'active'
     RETURNING "administrator"."id",
               "administrator"."user_id",
               "administrator"."status"::text,
               "administrator"."granted_at",
               "administrator"."revoked_at",
               "administrator"."created_at",
               "administrator"."updated_at";
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."require_active_platform_admin"() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_count"(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_list"(text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_find"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_find_by_user"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_find_for_update"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_lock_active_ids"() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_count_active"() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_user_for_share"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_insert"(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_reactivate"(uuid, timestamp with time zone) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."platform_admin_revoke"(uuid, timestamp with time zone) FROM PUBLIC;
