-- 0057 Prompt 20: worker function authorization/tenant binding hardening (F-13/F-14).
--
-- Forward-only. No historical migration rewritten.
-- Fixes:
-- - F-13: due_work_materialize_reminder binds p_institution_id and recipient
--   memberships to the locked schedule row's institution; mismatches fail closed.
-- - F-14: due_work_retry_snapshot requires claim token to match the locked intent
--   lease in WHERE (not only LEFT JOIN), so stale/missing claims return no row.

CREATE OR REPLACE FUNCTION "app_security"."due_work_materialize_reminder"(
  "p_requested_schedule_id" uuid,
  "p_claim_token" uuid,
  "p_institution_id" uuid,
  "p_recipient_membership_ids" uuid[],
  "p_event_type" text,
  "p_title" text,
  "p_body" text,
  "p_target_path" text,
  "p_actor_membership_id" uuid,
  "p_source_entity_type" text,
  "p_source_entity_id" uuid,
  "p_processed_at" timestamp with time zone
)
RETURNS TABLE ("outcome" text, "notification_id" uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  "v_schedule_state" text;
  "v_schedule_lease" uuid;
  "v_schedule_institution_id" uuid;
  "v_created_notification_id" uuid;
  "v_invalid_recipient_count" integer;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();

  IF "p_requested_schedule_id" IS NULL OR "p_claim_token" IS NULL
     OR "p_institution_id" IS NULL OR "p_recipient_membership_ids" IS NULL
     OR "p_event_type" IS NULL OR char_length("p_event_type") NOT BETWEEN 1 AND 100
     OR "p_title" IS NULL OR char_length("p_title") NOT BETWEEN 1 AND 255
     OR "p_body" IS NULL OR char_length("p_body") NOT BETWEEN 1 AND 1000
     OR "p_target_path" IS NULL OR char_length("p_target_path") NOT BETWEEN 1 AND 255
     OR "p_source_entity_type" IS NULL OR char_length("p_source_entity_type") NOT BETWEEN 1 AND 50
     OR "p_source_entity_id" IS NULL OR "p_processed_at" IS NULL
     OR cardinality("p_recipient_membership_ids") > 500 THEN
    RAISE EXCEPTION 'invalid reminder materialization arguments' USING ERRCODE = '22023';
  END IF;

  SELECT "schedule"."state", "schedule"."lease_token", "schedule"."institution_id"
    INTO "v_schedule_state", "v_schedule_lease", "v_schedule_institution_id"
    FROM "public"."notification_reminder_schedules" AS "schedule"
   WHERE "schedule"."id" = "p_requested_schedule_id"
   FOR UPDATE;

  IF NOT FOUND OR "v_schedule_state" <> 'processing'
     OR "v_schedule_lease" IS DISTINCT FROM "p_claim_token"
     OR "v_schedule_institution_id" IS DISTINCT FROM "p_institution_id" THEN
    due_work_materialize_reminder."outcome" := 'stale';
    due_work_materialize_reminder."notification_id" := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT count(*)::integer INTO "v_invalid_recipient_count"
    FROM (
      SELECT DISTINCT "recipient"."membership_id"
        FROM unnest("p_recipient_membership_ids") AS "recipient"("membership_id")
    ) AS "requested"
    LEFT JOIN "public"."institution_memberships" AS "membership"
      ON "membership"."id" = "requested"."membership_id"
     AND "membership"."institution_id" = "p_institution_id"
   WHERE "requested"."membership_id" IS NULL OR "membership"."id" IS NULL;

  IF "v_invalid_recipient_count" > 0 THEN
    RAISE EXCEPTION 'recipient membership does not belong to claimed institution' USING ERRCODE = '42501';
  END IF;

  IF "p_actor_membership_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "public"."institution_memberships" AS "actor"
     WHERE "actor"."id" = "p_actor_membership_id"
       AND "actor"."institution_id" = "p_institution_id"
  ) THEN
    RAISE EXCEPTION 'actor membership does not belong to claimed institution' USING ERRCODE = '42501';
  END IF;

  INSERT INTO "public"."notifications" (
    "institution_id", "event_type", "title", "body", "target_path",
    "actor_membership_id", "source_entity_type", "source_entity_id"
  )
  VALUES (
    "p_institution_id", "p_event_type", "p_title", "p_body", "p_target_path",
    "p_actor_membership_id", "p_source_entity_type", "p_source_entity_id"
  )
  ON CONFLICT (
    "institution_id", "source_entity_type", "source_entity_id", "event_type"
  ) DO NOTHING
  RETURNING "id" INTO "v_created_notification_id";

  IF "v_created_notification_id" IS NOT NULL THEN
    INSERT INTO "public"."notification_recipients" (
      "institution_id", "notification_id", "membership_id"
    )
    SELECT "p_institution_id", "v_created_notification_id", "recipient"."membership_id"
      FROM (
        SELECT DISTINCT "membership_id"
          FROM unnest("p_recipient_membership_ids") AS "recipient"("membership_id")
      ) AS "recipient"
    ON CONFLICT ("notification_id", "membership_id") DO NOTHING;
  END IF;

  UPDATE "public"."notification_reminder_schedules"
     SET "state" = 'materialized', "processed_at" = "p_processed_at",
         "lease_token" = NULL, "lease_until" = NULL,
         "updated_at" = "p_processed_at"
   WHERE "id" = "p_requested_schedule_id"
     AND "state" = 'processing'
     AND "lease_token" = "p_claim_token"
     AND "institution_id" = "p_institution_id";

  due_work_materialize_reminder."outcome" := 'materialized';
  due_work_materialize_reminder."notification_id" := "v_created_notification_id";
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_retry_snapshot"(
  "requested_intent_id" uuid, "claim_token" uuid
)
RETURNS TABLE (
  "intent_id" uuid, "notification_id" uuid, "channel" text, "intent_status" text,
  "next_attempt_at" timestamp with time zone, "lease_token" uuid,
  "event_type" text, "title" text, "body" text,
  "membership_id" uuid, "email" text, "phone" text,
  "has_in_progress_attempt" boolean, "max_attempt_number" integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  RETURN QUERY
    SELECT "intent"."id", "intent"."notification_id", "intent"."channel",
           "intent"."status", "intent"."next_attempt_at", "intent"."lease_token",
           "notification"."event_type"::text, "notification"."title"::text,
           "notification"."body"::text, "recipient"."membership_id",
           "user"."email"::text, "user"."phone",
           EXISTS (
             SELECT 1 FROM "public"."notification_delivery_attempts" AS "active_attempt"
              WHERE "active_attempt"."intent_id" = "intent"."id"
                AND "active_attempt"."status" = 'in_progress'
           ),
           COALESCE((
             SELECT max("attempt"."attempt_number")
               FROM "public"."notification_delivery_attempts" AS "attempt"
              WHERE "attempt"."intent_id" = "intent"."id"
           ), 0)::integer
      FROM "public"."notification_delivery_intents" AS "intent"
      JOIN "public"."notifications" AS "notification"
        ON "notification"."id" = "intent"."notification_id"
      LEFT JOIN "public"."notification_recipients" AS "recipient"
        ON "recipient"."notification_id" = "notification"."id"
       AND "recipient"."institution_id" = "notification"."institution_id"
      LEFT JOIN "public"."institution_memberships" AS "membership"
        ON "membership"."id" = "recipient"."membership_id"
       AND "membership"."institution_id" = "recipient"."institution_id"
      LEFT JOIN "public"."application_users" AS "user"
        ON "user"."id" = "membership"."user_id"
     WHERE "intent"."id" = "requested_intent_id"
       AND "intent"."lease_token" = "claim_token";
END;
$$;

REVOKE ALL ON FUNCTION "app_security"."due_work_materialize_reminder"(uuid, uuid, uuid, uuid[], text, text, text, text, uuid, text, uuid, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_retry_snapshot"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_materialize_reminder"(uuid, uuid, uuid, uuid[], text, text, text, text, uuid, text, uuid, timestamp with time zone) FROM "education_platform_runtime";
REVOKE ALL ON FUNCTION "app_security"."due_work_retry_snapshot"(uuid, uuid) FROM "education_platform_runtime";
DO $p20_restore_worker_grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'education_platform_restricted') THEN
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_materialize_reminder"(uuid, uuid, uuid, uuid[], text, text, text, text, uuid, text, uuid, timestamp with time zone) TO "education_platform_restricted";
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_retry_snapshot"(uuid, uuid) TO "education_platform_restricted";
  END IF;
END
$p20_restore_worker_grants$;
