CREATE TABLE "notification_delivery_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"last_error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_delivery_intents_channel_ck" CHECK ("notification_delivery_intents"."channel" IN ('email', 'sms', 'push')),
	CONSTRAINT "notification_delivery_intents_status_ck" CHECK ("notification_delivery_intents"."status" IN ('ready', 'succeeded', 'failed_retryable', 'failed_permanent'))
);
--> statement-breakpoint
CREATE TABLE "notification_delivery_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"provider" text NOT NULL,
	"status" text NOT NULL,
	"provider_message_id" text,
	"error_code" text,
	"retryable" boolean,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "notification_delivery_attempts_status_ck" CHECK ("notification_delivery_attempts"."status" IN ('in_progress', 'succeeded', 'failed')),
	CONSTRAINT "notification_delivery_attempts_attempt_number_ck" CHECK ("notification_delivery_attempts"."attempt_number" >= 1)
);
--> statement-breakpoint
-- SEMANTIC IDEMPOTENCY (not time-window, not text): exactly ONE logical
-- delivery intent per (notification, channel). Sequential, concurrent and
-- lost-response re-orchestration all collapse onto the same row — the
-- database, not the application, is the duplicate-send guard.
CREATE UNIQUE INDEX "notification_delivery_intents_notification_channel_unique" ON "notification_delivery_intents" ("notification_id", "channel");
--> statement-breakpoint
-- Prompt-6 discoverability: locate retryable/ready work without table scans.
CREATE INDEX "notification_delivery_intents_status_idx" ON "notification_delivery_intents" ("status");
--> statement-breakpoint
CREATE INDEX "notification_delivery_intents_channel_status_idx" ON "notification_delivery_intents" ("channel", "status");
--> statement-breakpoint
-- Two concurrent workers can never reserve "attempt #1" for the same intent.
CREATE UNIQUE INDEX "notification_delivery_attempts_intent_attempt_unique" ON "notification_delivery_attempts" ("intent_id", "attempt_number");
--> statement-breakpoint
CREATE INDEX "notification_delivery_attempts_intent_idx" ON "notification_delivery_attempts" ("intent_id", "started_at" DESC);
--> statement-breakpoint
ALTER TABLE "public"."notification_delivery_intents" ADD CONSTRAINT "notification_delivery_intents_notification_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "public"."notification_delivery_attempts" ADD CONSTRAINT "notification_delivery_attempts_intent_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."notification_delivery_intents"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- RLS (defence in depth; delivery rows are tenant-scoped TRANSITIVELY via
-- their notification — same join-back pattern the platform uses for
-- notification_recipients' composite FKs). Platform Admin gets NO implicit
-- access; the restricted application role operates inside the tenant scope
-- like every other tenant table.
ALTER TABLE "public"."notification_delivery_intents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_intents_tenant_select" ON "public"."notification_delivery_intents";
--> statement-breakpoint
CREATE POLICY "notification_delivery_intents_tenant_select" ON "public"."notification_delivery_intents" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."notifications" WHERE "notifications"."id" = "notification_delivery_intents"."notification_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_intents_tenant_insert" ON "public"."notification_delivery_intents";
--> statement-breakpoint
CREATE POLICY "notification_delivery_intents_tenant_insert" ON "public"."notification_delivery_intents" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (EXISTS (SELECT 1 FROM "public"."notifications" WHERE "notifications"."id" = "notification_delivery_intents"."notification_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_intents_tenant_update" ON "public"."notification_delivery_intents";
--> statement-breakpoint
CREATE POLICY "notification_delivery_intents_tenant_update" ON "public"."notification_delivery_intents" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."notifications" WHERE "notifications"."id" = "notification_delivery_intents"."notification_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"())) WITH CHECK (EXISTS (SELECT 1 FROM "public"."notifications" WHERE "notifications"."id" = "notification_delivery_intents"."notification_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_intents_tenant_delete" ON "public"."notification_delivery_intents";
--> statement-breakpoint
CREATE POLICY "notification_delivery_intents_tenant_delete" ON "public"."notification_delivery_intents" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."notifications" WHERE "notifications"."id" = "notification_delivery_intents"."notification_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
ALTER TABLE "public"."notification_delivery_attempts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_attempts_tenant_select" ON "public"."notification_delivery_attempts";
--> statement-breakpoint
CREATE POLICY "notification_delivery_attempts_tenant_select" ON "public"."notification_delivery_attempts" AS PERMISSIVE FOR SELECT TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."notification_delivery_intents" JOIN "public"."notifications" ON "notifications"."id" = "notification_delivery_intents"."notification_id" WHERE "notification_delivery_intents"."id" = "notification_delivery_attempts"."intent_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_attempts_tenant_insert" ON "public"."notification_delivery_attempts";
--> statement-breakpoint
CREATE POLICY "notification_delivery_attempts_tenant_insert" ON "public"."notification_delivery_attempts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (EXISTS (SELECT 1 FROM "public"."notification_delivery_intents" JOIN "public"."notifications" ON "notifications"."id" = "notification_delivery_intents"."notification_id" WHERE "notification_delivery_intents"."id" = "notification_delivery_attempts"."intent_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_attempts_tenant_update" ON "public"."notification_delivery_attempts";
--> statement-breakpoint
CREATE POLICY "notification_delivery_attempts_tenant_update" ON "public"."notification_delivery_attempts" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."notification_delivery_intents" JOIN "public"."notifications" ON "notifications"."id" = "notification_delivery_intents"."notification_id" WHERE "notification_delivery_intents"."id" = "notification_delivery_attempts"."intent_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"())) WITH CHECK (EXISTS (SELECT 1 FROM "public"."notification_delivery_intents" JOIN "public"."notifications" ON "notifications"."id" = "notification_delivery_intents"."notification_id" WHERE "notification_delivery_intents"."id" = "notification_delivery_attempts"."intent_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
--> statement-breakpoint
DROP POLICY IF EXISTS "notification_delivery_attempts_tenant_delete" ON "public"."notification_delivery_attempts";
--> statement-breakpoint
CREATE POLICY "notification_delivery_attempts_tenant_delete" ON "public"."notification_delivery_attempts" AS PERMISSIVE FOR DELETE TO PUBLIC USING (EXISTS (SELECT 1 FROM "public"."notification_delivery_intents" JOIN "public"."notifications" ON "notifications"."id" = "notification_delivery_intents"."notification_id" WHERE "notification_delivery_intents"."id" = "notification_delivery_attempts"."intent_id" AND "notifications"."institution_id" = "app_security"."validated_membership_institution"()));
