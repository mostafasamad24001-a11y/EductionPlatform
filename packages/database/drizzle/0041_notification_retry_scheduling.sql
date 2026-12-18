CREATE TABLE "notification_reminder_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"reminder_type" text NOT NULL,
	"source_kind" text NOT NULL,
	"source_id" uuid NOT NULL,
	"source_fingerprint" text NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'scheduled' NOT NULL,
	"dedupe_key" text NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"processed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancellation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_reminder_schedules_type_len_ck" CHECK (char_length("notification_reminder_schedules"."reminder_type") >= 1 AND char_length("notification_reminder_schedules"."reminder_type") <= 100),
	CONSTRAINT "notification_reminder_schedules_source_kind_len_ck" CHECK (char_length("notification_reminder_schedules"."source_kind") >= 1 AND char_length("notification_reminder_schedules"."source_kind") <= 50),
	CONSTRAINT "notification_reminder_schedules_fingerprint_len_ck" CHECK (char_length("notification_reminder_schedules"."source_fingerprint") >= 1 AND char_length("notification_reminder_schedules"."source_fingerprint") <= 200),
	CONSTRAINT "notification_reminder_schedules_dedupe_len_ck" CHECK (char_length("notification_reminder_schedules"."dedupe_key") >= 1 AND char_length("notification_reminder_schedules"."dedupe_key") <= 250),
	CONSTRAINT "notification_reminder_schedules_lease_ck" CHECK ((("notification_reminder_schedules"."lease_until" IS NULL) AND ("notification_reminder_schedules"."lease_token" IS NULL)) OR (("notification_reminder_schedules"."lease_until" IS NOT NULL) AND ("notification_reminder_schedules"."lease_token" IS NOT NULL))),
	CONSTRAINT "notification_reminder_schedules_processed_ck" CHECK (("notification_reminder_schedules"."processed_at" IS NULL) OR ("notification_reminder_schedules"."state" = 'materialized')),
	CONSTRAINT "notification_reminder_schedules_cancelled_ck" CHECK (("notification_reminder_schedules"."cancelled_at" IS NULL) OR ("notification_reminder_schedules"."state" = 'cancelled')),
	CONSTRAINT "notification_reminder_schedules_reason_ck" CHECK (("notification_reminder_schedules"."cancellation_reason" IS NULL) AND ("notification_reminder_schedules"."state" <> 'cancelled') OR (("notification_reminder_schedules"."cancellation_reason" IS NOT NULL) AND ("notification_reminder_schedules"."state" = 'cancelled') AND ("notification_reminder_schedules"."cancellation_reason" IN ('source_cancelled', 'source_rescheduled', 'source_completed', 'recipient_ineligible', 'policy_suppressed'))))
);
--> statement-breakpoint
ALTER TABLE "notification_delivery_attempts" ADD COLUMN "reconciled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_delivery_intents" ADD COLUMN "next_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_delivery_intents" ADD COLUMN "lease_token" uuid;--> statement-breakpoint
ALTER TABLE "notification_delivery_intents" ADD COLUMN "lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_reminder_schedules" ADD CONSTRAINT "notification_reminder_schedules_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_reminder_schedules_dedupe_key_unique" ON "notification_reminder_schedules" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "notification_reminder_schedules_due_idx" ON "notification_reminder_schedules" USING btree ("state","scheduled_for");--> statement-breakpoint
CREATE INDEX "notification_reminder_schedules_source_idx" ON "notification_reminder_schedules" USING btree ("source_kind","source_id");--> statement-breakpoint
CREATE INDEX "notification_delivery_intents_due_idx" ON "notification_delivery_intents" USING btree ("status","next_attempt_at");--> statement-breakpoint
ALTER TABLE "notification_delivery_intents" ADD CONSTRAINT "notification_delivery_intents_retry_schedule_ck" CHECK (("notification_delivery_intents"."next_attempt_at" IS NULL) OR ("notification_delivery_intents"."status" = 'failed_retryable'));--> statement-breakpoint
ALTER TABLE "notification_delivery_intents" ADD CONSTRAINT "notification_delivery_intents_lease_ck" CHECK ((("notification_delivery_intents"."lease_until" IS NULL) AND ("notification_delivery_intents"."lease_token" IS NULL)) OR (("notification_delivery_intents"."lease_until" IS NOT NULL) AND ("notification_delivery_intents"."lease_token" IS NOT NULL)));
--> statement-breakpoint
-- Prompt 6: the intent status domain gains two TERMINAL states (exhausted =
-- retry budget spent, uncertain = provider outcome unknowable). Drizzle does
-- not diff CHECK lists, so the constraint is recreated explicitly: every
-- legacy value stays valid and both new states become storable.
ALTER TABLE "public"."notification_delivery_intents" DROP CONSTRAINT "notification_delivery_intents_status_ck";--> statement-breakpoint
ALTER TABLE "public"."notification_delivery_intents" ADD CONSTRAINT "notification_delivery_intents_status_ck" CHECK ("notification_delivery_intents"."status" IN ('ready', 'succeeded', 'failed_retryable', 'failed_permanent', 'exhausted', 'uncertain'));--> statement-breakpoint
-- RLS: reminder schedules are DIRECT tenant rows. The tenant is the
-- institution of the source entity, resolved server-side when the schedule
-- was created — a client can never point a schedule at another tenant.
-- Platform Admin gets NO implicit access; the restricted role operates
-- inside the tenant scope like every other tenant table.
ALTER TABLE "public"."notification_reminder_schedules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "notification_reminder_schedules_tenant_select" ON "public"."notification_reminder_schedules";--> statement-breakpoint
CREATE POLICY "notification_reminder_schedules_tenant_select" ON "public"."notification_reminder_schedules"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "notification_reminder_schedules_tenant_insert" ON "public"."notification_reminder_schedules";--> statement-breakpoint
CREATE POLICY "notification_reminder_schedules_tenant_insert" ON "public"."notification_reminder_schedules"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "notification_reminder_schedules_tenant_update" ON "public"."notification_reminder_schedules";--> statement-breakpoint
CREATE POLICY "notification_reminder_schedules_tenant_update" ON "public"."notification_reminder_schedules"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"())
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "notification_reminder_schedules_tenant_delete" ON "public"."notification_reminder_schedules";--> statement-breakpoint
CREATE POLICY "notification_reminder_schedules_tenant_delete" ON "public"."notification_reminder_schedules"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
-- NO DATA STATEMENTS: this migration never inserts or updates a row, so no
-- legacy notification gains a retry schedule, no reminder is backfilled and
-- nothing can be sent during an upgrade.