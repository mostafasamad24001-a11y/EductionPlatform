-- 0053 — Narrow cross-tenant claim operations for the scheduled worker.
--
-- These functions are available only after the backend explicitly sets the
-- non-login restricted role for a worker transaction. They do not grant table
-- privileges or accept arbitrary SQL, tenant IDs, or row predicates.
CREATE OR REPLACE FUNCTION "app_security"."due_work_assert_worker_role"()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF session_user IS DISTINCT FROM 'education_platform_runtime'
     OR current_setting('role', true) IS DISTINCT FROM 'education_platform_restricted' THEN
    RAISE EXCEPTION 'restricted worker role required' USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_claim_stale_intents"(
  "claimed_at" timestamp with time zone,
  "lease_until_at" timestamp with time zone,
  "claim_token" uuid,
  "stale_before" timestamp with time zone,
  "row_limit" integer
)
RETURNS TABLE ("id" uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "row_limit" IS NULL OR "row_limit" < 1 OR "row_limit" > 100
     OR "claim_token" IS NULL OR "claimed_at" IS NULL
     OR "lease_until_at" IS NULL OR "stale_before" IS NULL THEN
    RAISE EXCEPTION 'invalid due-work claim arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    WITH "stale" AS (
      SELECT "intent"."id"
        FROM "public"."notification_delivery_intents" AS "intent"
        JOIN "public"."notification_delivery_attempts" AS "attempt"
          ON "attempt"."intent_id" = "intent"."id"
       WHERE "attempt"."status" = 'in_progress'
         AND "attempt"."started_at" <= "stale_before"
         AND "intent"."status" IN ('ready', 'failed_retryable')
         AND ("intent"."lease_until" IS NULL OR "intent"."lease_until" <= "claimed_at")
       ORDER BY "attempt"."started_at", "intent"."id"
       LIMIT "row_limit"
       FOR UPDATE OF "intent" SKIP LOCKED
    )
    UPDATE "public"."notification_delivery_intents" AS "target"
       SET "lease_token" = "claim_token",
           "lease_until" = "lease_until_at",
           "updated_at" = "claimed_at"
      FROM "stale"
     WHERE "target"."id" = "stale"."id"
       AND ("target"."lease_until" IS NULL OR "target"."lease_until" <= "claimed_at")
    RETURNING "target"."id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_claim_retries"(
  "claimed_at" timestamp with time zone,
  "lease_until_at" timestamp with time zone,
  "claim_token" uuid,
  "row_limit" integer
)
RETURNS TABLE ("id" uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "row_limit" IS NULL OR "row_limit" < 1 OR "row_limit" > 100
     OR "claim_token" IS NULL OR "claimed_at" IS NULL
     OR "lease_until_at" IS NULL THEN
    RAISE EXCEPTION 'invalid due-work claim arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    WITH "due" AS (
      SELECT "intent"."id"
        FROM "public"."notification_delivery_intents" AS "intent"
       WHERE "intent"."status" = 'failed_retryable'
         AND "intent"."next_attempt_at" IS NOT NULL
         AND "intent"."next_attempt_at" <= "claimed_at"
         AND ("intent"."lease_until" IS NULL OR "intent"."lease_until" <= "claimed_at")
         AND NOT EXISTS (
           SELECT 1
             FROM "public"."notification_delivery_attempts" AS "attempt"
            WHERE "attempt"."intent_id" = "intent"."id"
              AND "attempt"."status" = 'in_progress'
         )
       ORDER BY "intent"."next_attempt_at", "intent"."id"
       LIMIT "row_limit"
       FOR UPDATE SKIP LOCKED
    )
    UPDATE "public"."notification_delivery_intents" AS "target"
       SET "lease_token" = "claim_token",
           "lease_until" = "lease_until_at",
           "updated_at" = "claimed_at"
      FROM "due"
     WHERE "target"."id" = "due"."id"
       AND ("target"."lease_until" IS NULL OR "target"."lease_until" <= "claimed_at")
    RETURNING "target"."id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_claim_reminders"(
  "claimed_at" timestamp with time zone,
  "lease_until_at" timestamp with time zone,
  "claim_token" uuid,
  "row_limit" integer
)
RETURNS TABLE (
  "id" uuid,
  "institution_id" uuid,
  "reminder_type" text,
  "source_kind" text,
  "source_id" uuid,
  "source_fingerprint" text,
  "scheduled_for" timestamp with time zone
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "row_limit" IS NULL OR "row_limit" < 1 OR "row_limit" > 100
     OR "claim_token" IS NULL OR "claimed_at" IS NULL
     OR "lease_until_at" IS NULL THEN
    RAISE EXCEPTION 'invalid due-work claim arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    WITH "due" AS (
      SELECT "schedule"."id"
        FROM "public"."notification_reminder_schedules" AS "schedule"
       WHERE "schedule"."state" IN ('scheduled', 'processing')
         AND "schedule"."scheduled_for" <= "claimed_at"
         AND ("schedule"."lease_until" IS NULL OR "schedule"."lease_until" <= "claimed_at")
       ORDER BY "schedule"."scheduled_for", "schedule"."id"
       LIMIT "row_limit"
       FOR UPDATE SKIP LOCKED
    )
    UPDATE "public"."notification_reminder_schedules" AS "target"
       SET "state" = 'processing',
           "lease_token" = "claim_token",
           "lease_until" = "lease_until_at",
           "updated_at" = "claimed_at"
      FROM "due"
     WHERE "target"."id" = "due"."id"
       AND ("target"."lease_until" IS NULL OR "target"."lease_until" <= "claimed_at")
    RETURNING "target"."id", "target"."institution_id", "target"."reminder_type",
              "target"."source_kind", "target"."source_id",
              "target"."source_fingerprint", "target"."scheduled_for";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_release_intent"(
  "requested_id" uuid, "claim_token" uuid
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "changed" integer;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  UPDATE "public"."notification_delivery_intents"
     SET "lease_token" = NULL, "lease_until" = NULL
   WHERE "id" = "requested_id" AND "lease_token" = "claim_token";
  GET DIAGNOSTICS "changed" = ROW_COUNT;
  RETURN "changed" > 0;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_release_reminder"(
  "requested_id" uuid, "claim_token" uuid
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "changed" integer;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  UPDATE "public"."notification_reminder_schedules"
     SET "lease_token" = NULL, "lease_until" = NULL
   WHERE "id" = "requested_id" AND "lease_token" = "claim_token";
  GET DIAGNOSTICS "changed" = ROW_COUNT;
  RETURN "changed" > 0;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_cancel_reminder"(
  "requested_id" uuid, "reason" text, "changed_at" timestamp with time zone,
  "claim_token" uuid
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "changed" integer;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "reason" NOT IN (
    'source_cancelled', 'source_rescheduled', 'source_completed',
    'recipient_ineligible', 'policy_suppressed'
  ) THEN
    RAISE EXCEPTION 'invalid reminder cancellation reason' USING ERRCODE = '22023';
  END IF;
  UPDATE "public"."notification_reminder_schedules"
     SET "state" = 'cancelled', "cancelled_at" = "changed_at",
         "cancellation_reason" = "reason", "lease_token" = NULL,
         "lease_until" = NULL, "updated_at" = "changed_at"
   WHERE "id" = "requested_id" AND "state" = 'processing'
     AND "lease_token" = "claim_token";
  GET DIAGNOSTICS "changed" = ROW_COUNT;
  RETURN "changed" > 0;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_reschedule_reminder"(
  "requested_id" uuid, "next_scheduled_for" timestamp with time zone,
  "next_fingerprint" text, "changed_at" timestamp with time zone,
  "claim_token" uuid
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "changed" integer;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "next_scheduled_for" IS NULL OR "next_fingerprint" IS NULL
     OR char_length("next_fingerprint") < 1 OR char_length("next_fingerprint") > 200 THEN
    RAISE EXCEPTION 'invalid reminder reschedule arguments' USING ERRCODE = '22023';
  END IF;
  UPDATE "public"."notification_reminder_schedules"
     SET "state" = 'scheduled', "scheduled_for" = "next_scheduled_for",
         "source_fingerprint" = "next_fingerprint", "lease_token" = NULL,
         "lease_until" = NULL, "updated_at" = "changed_at"
   WHERE "id" = "requested_id" AND "state" = 'processing'
     AND "lease_token" = "claim_token";
  GET DIAGNOSTICS "changed" = ROW_COUNT;
  RETURN "changed" > 0;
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
      LEFT JOIN "public"."notifications" AS "notification"
        ON "notification"."id" = "intent"."notification_id"
       AND "intent"."lease_token" = "claim_token"
      LEFT JOIN "public"."notification_recipients" AS "recipient"
        ON "recipient"."notification_id" = "notification"."id"
       AND "recipient"."institution_id" = "notification"."institution_id"
      LEFT JOIN "public"."institution_memberships" AS "membership"
        ON "membership"."id" = "recipient"."membership_id"
       AND "membership"."institution_id" = "recipient"."institution_id"
      LEFT JOIN "public"."application_users" AS "user"
        ON "user"."id" = "membership"."user_id"
     WHERE "intent"."id" = "requested_intent_id";
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_suppress_retry"(
  "requested_intent_id" uuid, "changed_at" timestamp with time zone,
  "claim_token" uuid
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "changed" integer;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  UPDATE "public"."notification_delivery_intents"
     SET "next_attempt_at" = NULL, "lease_token" = NULL,
         "lease_until" = NULL, "updated_at" = "changed_at"
   WHERE "id" = "requested_intent_id"
     AND "lease_token" = "claim_token"
     AND "status" = 'failed_retryable';
  GET DIAGNOSTICS "changed" = ROW_COUNT;
  RETURN "changed" > 0;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_reserve_retry_attempt"(
  "requested_intent_id" uuid, "claim_token" uuid,
  "provider_name" text, "started_at" timestamp with time zone
)
RETURNS TABLE ("outcome" text, "attempt_id" uuid, "reserved_number" integer)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  "intent_status" text;
  "intent_lease" uuid;
  "next_attempt" timestamp with time zone;
  "next_number" integer;
  "new_attempt_id" uuid;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "provider_name" IS NULL OR char_length("provider_name") < 1
     OR char_length("provider_name") > 100 OR "started_at" IS NULL THEN
    RAISE EXCEPTION 'invalid retry attempt arguments' USING ERRCODE = '22023';
  END IF;
  SELECT "intent"."status", "intent"."lease_token", "intent"."next_attempt_at"
    INTO "intent_status", "intent_lease", "next_attempt"
    FROM "public"."notification_delivery_intents" AS "intent"
   WHERE "intent"."id" = "requested_intent_id"
   FOR UPDATE;
  IF NOT FOUND THEN
    "outcome" := 'missing'; RETURN NEXT; RETURN;
  END IF;
  IF "intent_status" <> 'failed_retryable' OR "next_attempt" IS NULL THEN
    "outcome" := 'not_due'; RETURN NEXT; RETURN;
  END IF;
  IF "intent_lease" IS DISTINCT FROM "claim_token" THEN
    "outcome" := 'stale'; RETURN NEXT; RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM "public"."notification_delivery_attempts" AS "attempt"
     WHERE "attempt"."intent_id" = "requested_intent_id"
       AND "attempt"."status" = 'in_progress'
  ) THEN
    "outcome" := 'in_progress_present'; RETURN NEXT; RETURN;
  END IF;
  SELECT (COALESCE(max("attempt"."attempt_number"), 0) + 1)::integer
    INTO "next_number"
    FROM "public"."notification_delivery_attempts" AS "attempt"
   WHERE "attempt"."intent_id" = "requested_intent_id";
  INSERT INTO "public"."notification_delivery_attempts" (
    "intent_id", "attempt_number", "provider", "status"
  )
  VALUES ("requested_intent_id", "next_number", "provider_name", 'in_progress')
  ON CONFLICT ("intent_id", "attempt_number") DO NOTHING
  RETURNING "id" INTO "new_attempt_id";
  IF "new_attempt_id" IS NULL THEN
    "outcome" := 'already_reserved'; RETURN NEXT; RETURN;
  END IF;
  "outcome" := 'reserved';
  "attempt_id" := "new_attempt_id";
  "reserved_number" := "next_number";
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_reserve_reconciliation"(
  "requested_intent_id" uuid, "claim_token" uuid,
  "reconciled_at_time" timestamp with time zone
)
RETURNS TABLE (
  "outcome" text, "attempt_id" uuid, "attempt_number" integer,
  "already_reconciled" boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  "intent_status" text;
  "intent_lease" uuid;
  "target_attempt_id" uuid;
  "target_attempt_number" integer;
  "target_reconciled_at" timestamp with time zone;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  SELECT "intent"."status", "intent"."lease_token"
    INTO "intent_status", "intent_lease"
    FROM "public"."notification_delivery_intents" AS "intent"
   WHERE "intent"."id" = "requested_intent_id"
   FOR UPDATE;
  IF NOT FOUND THEN
    "outcome" := 'missing'; RETURN NEXT; RETURN;
  END IF;
  IF "intent_status" IN ('succeeded', 'failed_permanent', 'exhausted', 'uncertain') THEN
    "outcome" := 'already_terminal'; RETURN NEXT; RETURN;
  END IF;
  IF "intent_lease" IS DISTINCT FROM "claim_token" THEN
    "outcome" := 'stale'; RETURN NEXT; RETURN;
  END IF;
  SELECT "attempt"."id", "attempt"."attempt_number", "attempt"."reconciled_at"
    INTO "target_attempt_id", "target_attempt_number", "target_reconciled_at"
    FROM "public"."notification_delivery_attempts" AS "attempt"
   WHERE "attempt"."intent_id" = "requested_intent_id"
     AND "attempt"."status" = 'in_progress'
   ORDER BY "attempt"."attempt_number"
   LIMIT 1
   FOR UPDATE;
  IF NOT FOUND THEN
    "outcome" := 'nothing_to_reconcile'; RETURN NEXT; RETURN;
  END IF;
  "attempt_id" := "target_attempt_id";
  "attempt_number" := "target_attempt_number";
  IF "target_reconciled_at" IS NOT NULL THEN
    "outcome" := 'already_reconciled';
    "already_reconciled" := true;
    RETURN NEXT; RETURN;
  END IF;
  UPDATE "public"."notification_delivery_attempts"
     SET "reconciled_at" = "reconciled_at_time"
   WHERE "id" = "target_attempt_id" AND "reconciled_at" IS NULL;
  IF NOT FOUND THEN
    "outcome" := 'stale'; RETURN NEXT; RETURN;
  END IF;
  "outcome" := 'reserved';
  "already_reconciled" := false;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_park_uncertain"(
  "requested_intent_id" uuid, "changed_at" timestamp with time zone,
  "claim_token" uuid
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE "changed" integer;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  UPDATE "public"."notification_delivery_intents"
     SET "status" = 'uncertain', "next_attempt_at" = NULL,
         "lease_token" = NULL, "lease_until" = NULL,
         "updated_at" = "changed_at"
   WHERE "id" = "requested_intent_id" AND "lease_token" = "claim_token";
  GET DIAGNOSTICS "changed" = ROW_COUNT;
  RETURN "changed" > 0;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."due_work_record_provider_result"(
  "requested_intent_id" uuid, "requested_attempt_id" uuid,
  "claim_token" uuid, "completed_at_time" timestamp with time zone,
  "provider_status" text, "provider_message" text,
  "failure_code" text, "failure_retryable" boolean, "retry_delay_ms" integer
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  "attempt_number_value" integer;
  "retryable_code" boolean;
  "intent_lease" uuid;
BEGIN
  PERFORM "app_security"."due_work_assert_worker_role"();
  IF "provider_status" NOT IN ('succeeded', 'failed')
     OR "completed_at_time" IS NULL
     OR ("provider_status" = 'failed' AND (
       "failure_code" IS NULL OR "failure_retryable" IS NULL
       OR "retry_delay_ms" IS NULL OR "retry_delay_ms" < 0 OR "retry_delay_ms" > 300000
     )) THEN
    RAISE EXCEPTION 'invalid provider result' USING ERRCODE = '22023';
  END IF;
  SELECT "intent"."lease_token"
    INTO "intent_lease"
    FROM "public"."notification_delivery_intents" AS "intent"
   WHERE "intent"."id" = "requested_intent_id"
   FOR UPDATE;
  IF NOT FOUND OR "intent_lease" IS DISTINCT FROM "claim_token" THEN
    RETURN 'stale';
  END IF;
  SELECT "attempt"."attempt_number"
    INTO "attempt_number_value"
    FROM "public"."notification_delivery_attempts" AS "attempt"
   WHERE "attempt"."id" = "requested_attempt_id"
     AND "attempt"."intent_id" = "requested_intent_id"
     AND "attempt"."status" = 'in_progress'
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'stale';
  END IF;
  IF "provider_status" = 'succeeded' THEN
    UPDATE "public"."notification_delivery_attempts"
       SET "status" = 'succeeded', "provider_message_id" = "provider_message",
           "completed_at" = "completed_at_time"
     WHERE "id" = "requested_attempt_id";
    UPDATE "public"."notification_delivery_intents"
       SET "status" = 'succeeded', "last_error_code" = NULL,
           "next_attempt_at" = NULL, "lease_token" = NULL,
           "lease_until" = NULL, "updated_at" = "completed_at_time"
     WHERE "id" = "requested_intent_id";
    RETURN 'succeeded';
  END IF;
  UPDATE "public"."notification_delivery_attempts"
     SET "status" = 'failed', "error_code" = "failure_code",
         "retryable" = "failure_retryable", "completed_at" = "completed_at_time"
   WHERE "id" = "requested_attempt_id";
  "retryable_code" :=
    "failure_code" = ANY(ARRAY['provider_unavailable', 'unknown_provider_failure', 'rate_limited'])
    OR "failure_code" LIKE '%\_provider\_temporary\_failure' ESCAPE '\';
  IF NOT "retryable_code" THEN
    UPDATE "public"."notification_delivery_intents"
       SET "status" = 'failed_permanent', "last_error_code" = "failure_code",
           "next_attempt_at" = NULL, "lease_token" = NULL,
           "lease_until" = NULL, "updated_at" = "completed_at_time"
     WHERE "id" = "requested_intent_id";
    RETURN 'permanently_failed';
  END IF;
  IF "attempt_number_value" >= 3 THEN
    UPDATE "public"."notification_delivery_intents"
       SET "status" = 'exhausted', "last_error_code" = "failure_code",
           "next_attempt_at" = NULL, "lease_token" = NULL,
           "lease_until" = NULL, "updated_at" = "completed_at_time"
     WHERE "id" = "requested_intent_id";
    RETURN 'exhausted';
  END IF;
  UPDATE "public"."notification_delivery_intents"
     SET "status" = 'failed_retryable', "last_error_code" = "failure_code",
         "next_attempt_at" = "completed_at_time" + ("retry_delay_ms" * interval '1 millisecond'),
         "lease_token" = NULL, "lease_until" = NULL,
         "updated_at" = "completed_at_time"
   WHERE "id" = "requested_intent_id";
  RETURN 'retry_scheduled';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app_security"."due_work_assert_worker_role"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_claim_stale_intents"(timestamp with time zone, timestamp with time zone, uuid, timestamp with time zone, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_claim_retries"(timestamp with time zone, timestamp with time zone, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_claim_reminders"(timestamp with time zone, timestamp with time zone, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_release_intent"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_release_reminder"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_cancel_reminder"(uuid, text, timestamp with time zone, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_reschedule_reminder"(uuid, timestamp with time zone, text, timestamp with time zone, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_retry_snapshot"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_suppress_retry"(uuid, timestamp with time zone, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_reserve_retry_attempt"(uuid, uuid, text, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_reserve_reconciliation"(uuid, uuid, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_park_uncertain"(uuid, timestamp with time zone, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "app_security"."due_work_record_provider_result"(uuid, uuid, uuid, timestamp with time zone, text, text, text, boolean, integer) FROM PUBLIC;
