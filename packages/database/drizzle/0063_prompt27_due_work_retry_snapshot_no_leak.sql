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
AS $fn$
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
     WHERE "intent"."id" = "requested_intent_id"
       AND "intent"."lease_token" = "claim_token";
END;
$fn$;
