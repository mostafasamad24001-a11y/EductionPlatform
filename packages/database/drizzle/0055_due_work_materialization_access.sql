-- 0055 — Narrow worker materialization and initial delivery access.
--
-- These functions are the remaining least-privilege boundary for the scheduled
-- worker. They are callable only after the backend sets the non-login
-- restricted role from the dedicated runtime login. They accept fixed
-- operation arguments only: no arbitrary SQL, no table names, no row
-- predicates, and no tenant identity supplied by a client.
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
  "v_created_notification_id" uuid;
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

  SELECT "schedule"."state", "schedule"."lease_token"
    INTO "v_schedule_state", "v_schedule_lease"
    FROM "public"."notification_reminder_schedules" AS "schedule"
   WHERE "schedule"."id" = "p_requested_schedule_id"
   FOR UPDATE;

  IF NOT FOUND OR "v_schedule_state" <> 'processing'
     OR "v_schedule_lease" IS DISTINCT FROM "p_claim_token" THEN
    due_work_materialize_reminder."outcome" := 'stale';
    due_work_materialize_reminder."notification_id" := NULL;
    RETURN NEXT;
    RETURN;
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
      FROM unnest("p_recipient_membership_ids") AS "recipient"("membership_id")
    ON CONFLICT ("notification_id", "membership_id") DO NOTHING;
  END IF;

  UPDATE "public"."notification_reminder_schedules"
     SET "state" = 'materialized', "processed_at" = "p_processed_at",
         "lease_token" = NULL, "lease_until" = NULL,
         "updated_at" = "p_processed_at"
   WHERE "id" = "p_requested_schedule_id"
     AND "state" = 'processing'
     AND "lease_token" = "p_claim_token";

  due_work_materialize_reminder."outcome" := 'materialized';
  due_work_materialize_reminder."notification_id" := "v_created_notification_id";
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_notification"(
  "p_requested_notification_id" uuid, "p_institution_id" uuid
)
RETURNS TABLE (
  "id" uuid, "event_type" text, "title" text, "body" text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  RETURN QUERY
    SELECT "notification"."id", "notification"."event_type"::text,
           "notification"."title"::text, "notification"."body"
      FROM "public"."notifications" AS "notification"
     WHERE "notification"."id" = "p_requested_notification_id"
       AND "notification"."institution_id" = "p_institution_id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_recipients"(
  "p_requested_notification_id" uuid, "p_institution_id" uuid
)
RETURNS TABLE ("membership_id" uuid, "email" text, "phone" text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  RETURN QUERY
    SELECT "recipient"."membership_id", "user"."email"::text, "user"."phone"
      FROM "public"."notification_recipients" AS "recipient"
      JOIN "public"."institution_memberships" AS "membership"
        ON "membership"."id" = "recipient"."membership_id"
       AND "membership"."institution_id" = "recipient"."institution_id"
      JOIN "public"."application_users" AS "user"
        ON "user"."id" = "membership"."user_id"
     WHERE "recipient"."notification_id" = "p_requested_notification_id"
       AND "recipient"."institution_id" = "p_institution_id"
     ORDER BY "recipient"."membership_id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_ensure_intent"(
  "p_requested_notification_id" uuid, "p_channel" text, "p_institution_id" uuid
)
RETURNS TABLE ("id" uuid, "status" text, "prior_attempt" boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  "v_resolved_intent_id" uuid;
  "v_status" text;
  "v_prior_attempt" boolean;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "p_channel" NOT IN ('email', 'sms') OR "p_institution_id" IS NULL THEN
    RAISE EXCEPTION 'invalid delivery intent arguments' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "public"."notifications" AS "notification"
     WHERE "notification"."id" = "p_requested_notification_id"
       AND "notification"."institution_id" = "p_institution_id"
  ) THEN
    RETURN;
  END IF;

  INSERT INTO "public"."notification_delivery_intents" (
    "notification_id", "channel", "status"
  )
  VALUES ("p_requested_notification_id", "p_channel", 'ready')
  ON CONFLICT ("notification_id", "channel") DO NOTHING
  RETURNING "id" INTO "v_resolved_intent_id";

  IF "v_resolved_intent_id" IS NULL THEN
    SELECT "intent"."id" INTO "v_resolved_intent_id"
      FROM "public"."notification_delivery_intents" AS "intent"
     WHERE "intent"."notification_id" = "p_requested_notification_id"
       AND "intent"."channel" = "p_channel";
  END IF;

  SELECT "intent"."status" INTO "v_status"
    FROM "public"."notification_delivery_intents" AS "intent"
   WHERE "intent"."id" = "v_resolved_intent_id";
  SELECT EXISTS (
    SELECT 1 FROM "public"."notification_delivery_attempts" AS "attempt"
     WHERE "attempt"."intent_id" = "v_resolved_intent_id"
  ) INTO "v_prior_attempt";

  due_work_ensure_intent."id" := "v_resolved_intent_id";
  due_work_ensure_intent."status" := "v_status";
  due_work_ensure_intent."prior_attempt" := "v_prior_attempt";
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_delivery_snapshot"(
  "p_requested_notification_id" uuid, "p_institution_id" uuid
)
RETURNS TABLE (
  "channel" text, "planned" boolean, "intent_status" text,
  "next_attempt_at" timestamp with time zone, "last_error_code" text,
  "attempt_count" integer, "last_attempt_at" timestamp with time zone
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  RETURN QUERY
    SELECT "channel_option"."value"::text,
           ("intent"."id" IS NOT NULL) AS "planned",
           "intent"."status",
           "intent"."next_attempt_at",
           "intent"."last_error_code",
           COALESCE("attempts"."attempt_count", 0)::integer,
           "attempts"."last_attempt_at"
      FROM (VALUES ('email'), ('sms')) AS "channel_option"("value")
      LEFT JOIN "public"."notification_delivery_intents" AS "intent"
        ON "intent"."notification_id" = "p_requested_notification_id"
       AND "intent"."channel" = "channel_option"."value"
      LEFT JOIN LATERAL (
        SELECT count(*)::integer AS "attempt_count",
               max("attempt"."started_at") AS "last_attempt_at"
          FROM "public"."notification_delivery_attempts" AS "attempt"
         WHERE "attempt"."intent_id" = "intent"."id"
      ) AS "attempts" ON TRUE
     WHERE EXISTS (
       SELECT 1 FROM "public"."notifications" AS "notification"
        WHERE "notification"."id" = "p_requested_notification_id"
          AND "notification"."institution_id" = "p_institution_id"
     );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_reserve_initial_attempt"(
  "p_requested_intent_id" uuid, "p_provider_name" text,
  "p_started_at" timestamp with time zone
)
RETURNS TABLE ("outcome" text, "attempt_id" uuid, "reserved_number" integer)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  "v_intent_status" text;
  "v_next_number" integer;
  "v_new_attempt_id" uuid;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "p_provider_name" IS NULL OR char_length("p_provider_name") NOT BETWEEN 1 AND 100
     OR "p_started_at" IS NULL THEN
    RAISE EXCEPTION 'invalid initial attempt arguments' USING ERRCODE = '22023';
  END IF;

  SELECT "intent"."status" INTO "v_intent_status"
    FROM "public"."notification_delivery_intents" AS "intent"
   WHERE "intent"."id" = "p_requested_intent_id"
   FOR UPDATE;
  IF NOT FOUND THEN
    due_work_reserve_initial_attempt."outcome" := 'missing'; RETURN NEXT; RETURN;
  END IF;
  IF "v_intent_status" <> 'ready' THEN
    due_work_reserve_initial_attempt."outcome" := 'not_due'; RETURN NEXT; RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM "public"."notification_delivery_attempts" AS "attempt"
     WHERE "attempt"."intent_id" = "p_requested_intent_id"
       AND "attempt"."status" = 'in_progress'
  ) THEN
    due_work_reserve_initial_attempt."outcome" := 'in_progress_present'; RETURN NEXT; RETURN;
  END IF;

  SELECT (COALESCE(max("attempt"."attempt_number"), 0) + 1)::integer
    INTO "v_next_number"
    FROM "public"."notification_delivery_attempts" AS "attempt"
   WHERE "attempt"."intent_id" = "p_requested_intent_id";
  INSERT INTO "public"."notification_delivery_attempts" (
    "intent_id", "attempt_number", "provider", "status"
  )
  VALUES ("p_requested_intent_id", "v_next_number", "p_provider_name", 'in_progress')
  ON CONFLICT ("intent_id", "attempt_number") DO NOTHING
  RETURNING "id" INTO "v_new_attempt_id";
  IF "v_new_attempt_id" IS NULL THEN
    due_work_reserve_initial_attempt."outcome" := 'already_reserved'; RETURN NEXT; RETURN;
  END IF;

  due_work_reserve_initial_attempt."outcome" := 'reserved';
  due_work_reserve_initial_attempt."attempt_id" := "v_new_attempt_id";
  due_work_reserve_initial_attempt."reserved_number" := "v_next_number";
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_record_initial_result"(
  "p_requested_intent_id" uuid, "p_requested_attempt_id" uuid,
  "p_completed_at_time" timestamp with time zone,
  "p_provider_status" text, "p_provider_message" text,
  "p_failure_code" text, "p_failure_retryable" boolean, "p_retry_delay_ms" integer
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  "v_attempt_number" integer;
  "v_retryable_code" boolean;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "p_provider_status" NOT IN ('succeeded', 'failed') OR "p_completed_at_time" IS NULL
     OR ("p_provider_status" = 'failed' AND (
       "p_failure_code" IS NULL OR "p_failure_retryable" IS NULL
       OR "p_retry_delay_ms" IS NULL OR "p_retry_delay_ms" < 0 OR "p_retry_delay_ms" > 300000
     )) THEN
    RAISE EXCEPTION 'invalid initial provider result' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM "public"."notification_delivery_intents" AS "intent"
   WHERE "intent"."id" = "p_requested_intent_id"
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;

  SELECT "attempt"."attempt_number"
    INTO "v_attempt_number"
    FROM "public"."notification_delivery_attempts" AS "attempt"
   WHERE "attempt"."id" = "p_requested_attempt_id"
     AND "attempt"."intent_id" = "p_requested_intent_id"
     AND "attempt"."status" = 'in_progress'
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'stale'; END IF;

  IF "p_provider_status" = 'succeeded' THEN
    UPDATE "public"."notification_delivery_attempts"
       SET "status" = 'succeeded', "provider_message_id" = "p_provider_message",
           "completed_at" = "p_completed_at_time"
     WHERE "id" = "p_requested_attempt_id";
    UPDATE "public"."notification_delivery_intents"
       SET "status" = 'succeeded', "last_error_code" = NULL,
           "next_attempt_at" = NULL, "lease_token" = NULL,
           "lease_until" = NULL, "updated_at" = "p_completed_at_time"
     WHERE "id" = "p_requested_intent_id";
    RETURN 'succeeded';
  END IF;

  UPDATE "public"."notification_delivery_attempts"
     SET "status" = 'failed', "error_code" = "p_failure_code",
         "retryable" = "p_failure_retryable", "completed_at" = "p_completed_at_time"
   WHERE "id" = "p_requested_attempt_id";

  "v_retryable_code" :=
    "p_failure_code" = ANY(ARRAY['provider_unavailable', 'unknown_provider_failure', 'rate_limited'])
    OR "p_failure_code" LIKE '%\_provider\_temporary\_failure' ESCAPE '\';
  IF NOT "v_retryable_code" THEN
    UPDATE "public"."notification_delivery_intents"
       SET "status" = 'failed_permanent', "last_error_code" = "p_failure_code",
           "next_attempt_at" = NULL, "lease_token" = NULL,
           "lease_until" = NULL, "updated_at" = "p_completed_at_time"
     WHERE "id" = "p_requested_intent_id";
    RETURN 'permanently_failed';
  END IF;
  IF "v_attempt_number" >= 3 THEN
    UPDATE "public"."notification_delivery_intents"
       SET "status" = 'exhausted', "last_error_code" = "p_failure_code",
           "next_attempt_at" = NULL, "lease_token" = NULL,
           "lease_until" = NULL, "updated_at" = "p_completed_at_time"
     WHERE "id" = "p_requested_intent_id";
    RETURN 'exhausted';
  END IF;
  UPDATE "public"."notification_delivery_intents"
     SET "status" = 'failed_retryable', "last_error_code" = "p_failure_code",
         "next_attempt_at" = "p_completed_at_time" + ("p_retry_delay_ms" * interval '1 millisecond'),
         "lease_token" = NULL, "lease_until" = NULL,
         "updated_at" = "p_completed_at_time"
   WHERE "id" = "p_requested_intent_id";
  RETURN 'retry_scheduled';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."due_work_materialize_reminder"(uuid, uuid, uuid, uuid[], text, text, text, text, uuid, text, uuid, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_notification"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_recipients"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_ensure_intent"(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_delivery_snapshot"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_reserve_initial_attempt"(uuid, text, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_record_initial_result"(uuid, uuid, timestamp with time zone, text, text, text, boolean, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_materialize_reminder"(uuid, uuid, uuid, uuid[], text, text, text, text, uuid, text, uuid, timestamp with time zone) FROM "education_platform_runtime";
REVOKE ALL ON FUNCTION "app_security"."due_work_notification"(uuid, uuid) FROM "education_platform_runtime";
REVOKE ALL ON FUNCTION "app_security"."due_work_recipients"(uuid, uuid) FROM "education_platform_runtime";
REVOKE ALL ON FUNCTION "app_security"."due_work_ensure_intent"(uuid, text, uuid) FROM "education_platform_runtime";
REVOKE ALL ON FUNCTION "app_security"."due_work_delivery_snapshot"(uuid, uuid) FROM "education_platform_runtime";
REVOKE ALL ON FUNCTION "app_security"."due_work_reserve_initial_attempt"(uuid, text, timestamp with time zone) FROM "education_platform_runtime";
REVOKE ALL ON FUNCTION "app_security"."due_work_record_initial_result"(uuid, uuid, timestamp with time zone, text, text, text, boolean, integer) FROM "education_platform_runtime";
-- The request/restricted roles are cluster-level objects and may be provisioned
-- after migrations in a fresh cluster. Keep the migration replay role-independent
-- and restore the approved worker grants only when the role already exists; the
-- dedicated privilege provisioning step grants the same functions when the role
-- is created later.
DO $p13_restore_worker_grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'education_platform_restricted') THEN
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_materialize_reminder"(uuid, uuid, uuid, uuid[], text, text, text, text, uuid, text, uuid, timestamp with time zone) TO "education_platform_restricted";
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_notification"(uuid, uuid) TO "education_platform_restricted";
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_recipients"(uuid, uuid) TO "education_platform_restricted";
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_ensure_intent"(uuid, text, uuid) TO "education_platform_restricted";
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_delivery_snapshot"(uuid, uuid) TO "education_platform_restricted";
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_reserve_initial_attempt"(uuid, text, timestamp with time zone) TO "education_platform_restricted";
    GRANT EXECUTE ON FUNCTION "app_security"."due_work_record_initial_result"(uuid, uuid, timestamp with time zone, text, text, text, boolean, integer) TO "education_platform_restricted";
  END IF;
END
$p13_restore_worker_grants$;
