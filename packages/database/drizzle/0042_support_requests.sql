-- Phase 8 Prompt 7 — Support Requests Foundation V2.
--
-- ONE cohesive migration: the canonical Support domain (tenant-local scope).
-- Layer separation: these are DOMAIN tables only. Notifications stay in
-- `notifications`; Audit stays in `audit_logs`; conversation lives here and
-- is never reconstructed from Audit rows.
--
-- Every table carries its own institution_id with composite,
-- tenant-consistent foreign keys (the notification_recipients precedent),
-- so the direct-tenant RLS policies below are trivially correct and a
-- cross-tenant row can never be linked.
--
-- NO DATA STATEMENTS: this migration never inserts a row — no permission,
-- role mapping, case, message or notification is fabricated; permissions and
-- role mappings come from the system seed, and Support Cases are created
-- only by real users.
CREATE TABLE "support_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"requester_membership_id" uuid NOT NULL,
	"case_number" varchar(20) NOT NULL,
	"subject" varchar(200) NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"resolved_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_cases_status_ck" CHECK ("support_cases"."status" IN ('open', 'in_progress', 'resolved', 'closed')),
	CONSTRAINT "support_cases_case_number_len_ck" CHECK (char_length("support_cases"."case_number") >= 4 AND char_length("support_cases"."case_number") <= 20),
	CONSTRAINT "support_cases_subject_len_ck" CHECK (char_length("support_cases"."subject") >= 1 AND char_length("support_cases"."subject") <= 200),
	CONSTRAINT "support_cases_version_ck" CHECK ("support_cases"."version" >= 1),
	CONSTRAINT "support_cases_resolved_at_ck" CHECK (("support_cases"."resolved_at" IS NULL) OR ("support_cases"."status" IN ('resolved', 'closed'))),
	CONSTRAINT "support_cases_closed_at_ck" CHECK (("support_cases"."closed_at" IS NULL) OR ("support_cases"."status" = 'closed'))
);
--> statement-breakpoint
CREATE TABLE "support_case_number_counters" (
	"institution_id" uuid PRIMARY KEY NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_case_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"author_membership_id" uuid NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_case_messages_visibility_ck" CHECK ("support_case_messages"."visibility" IN ('public', 'internal')),
	CONSTRAINT "support_case_messages_body_len_ck" CHECK (char_length("support_case_messages"."body") >= 1 AND char_length("support_case_messages"."body") <= 5000)
);
--> statement-breakpoint
CREATE TABLE "support_case_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor_membership_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_case_status_history_from_ck" CHECK (("support_case_status_history"."from_status" IS NULL) OR ("support_case_status_history"."from_status" IN ('open', 'in_progress', 'resolved', 'closed'))),
	CONSTRAINT "support_case_status_history_to_ck" CHECK ("support_case_status_history"."to_status" IN ('open', 'in_progress', 'resolved', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "support_case_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"object_key" varchar(500) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"content_type" varchar(100) NOT NULL,
	"byte_size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_case_attachments_byte_size_ck" CHECK ("support_case_attachments"."byte_size" >= 1 AND "support_case_attachments"."byte_size" <= 5242880),
	CONSTRAINT "support_case_attachments_filename_len_ck" CHECK (char_length("support_case_attachments"."original_filename") >= 1 AND char_length("support_case_attachments"."original_filename") <= 255)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "support_cases_institution_id_unique" ON "support_cases" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "support_cases_institution_case_number_unique" ON "support_cases" USING btree ("institution_id","case_number");--> statement-breakpoint
CREATE UNIQUE INDEX "support_case_messages_institution_id_unique" ON "support_case_messages" USING btree ("institution_id","id");--> statement-breakpoint
ALTER TABLE "support_cases" ADD CONSTRAINT "support_cases_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_cases" ADD CONSTRAINT "support_cases_requester_fk" FOREIGN KEY ("institution_id", "requester_membership_id") REFERENCES "public"."institution_memberships"("institution_id", "id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_number_counters" ADD CONSTRAINT "support_case_number_counters_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_messages" ADD CONSTRAINT "support_case_messages_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_messages" ADD CONSTRAINT "support_case_messages_case_fk" FOREIGN KEY ("institution_id", "case_id") REFERENCES "public"."support_cases"("institution_id", "id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_messages" ADD CONSTRAINT "support_case_messages_author_fk" FOREIGN KEY ("institution_id", "author_membership_id") REFERENCES "public"."institution_memberships"("institution_id", "id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_status_history" ADD CONSTRAINT "support_case_status_history_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_status_history" ADD CONSTRAINT "support_case_status_history_case_fk" FOREIGN KEY ("institution_id", "case_id") REFERENCES "public"."support_cases"("institution_id", "id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_status_history" ADD CONSTRAINT "support_case_status_history_actor_fk" FOREIGN KEY ("institution_id", "actor_membership_id") REFERENCES "public"."institution_memberships"("institution_id", "id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_attachments" ADD CONSTRAINT "support_case_attachments_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_case_attachments" ADD CONSTRAINT "support_case_attachments_message_fk" FOREIGN KEY ("institution_id", "message_id") REFERENCES "public"."support_case_messages"("institution_id", "id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_cases_requester_idx" ON "support_cases" USING btree ("institution_id","requester_membership_id","created_at" desc);--> statement-breakpoint
CREATE INDEX "support_cases_staff_queue_idx" ON "support_cases" USING btree ("institution_id","status","last_activity_at" desc);--> statement-breakpoint
CREATE INDEX "support_case_messages_case_idx" ON "support_case_messages" USING btree ("institution_id","case_id","created_at","id");--> statement-breakpoint
CREATE INDEX "support_case_status_history_case_idx" ON "support_case_status_history" USING btree ("institution_id","case_id","occurred_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "support_case_attachments_object_key_unique" ON "support_case_attachments" USING btree ("institution_id","object_key");--> statement-breakpoint
CREATE INDEX "support_case_attachments_message_idx" ON "support_case_attachments" USING btree ("institution_id","message_id");--> statement-breakpoint
-- RLS: all five Support tables are DIRECT tenant rows. The tenant is the
-- institution of the case, resolved server-side from the authenticated
-- tenant context - a client can never point a case (or any child row) at
-- another tenant. Platform Admin gets NO implicit access; the restricted
-- role operates inside the tenant scope like every other tenant table.
ALTER TABLE "public"."support_cases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "support_cases_tenant_select" ON "public"."support_cases";--> statement-breakpoint
CREATE POLICY "support_cases_tenant_select" ON "public"."support_cases"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_cases_tenant_insert" ON "public"."support_cases";--> statement-breakpoint
CREATE POLICY "support_cases_tenant_insert" ON "public"."support_cases"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_cases_tenant_update" ON "public"."support_cases";--> statement-breakpoint
CREATE POLICY "support_cases_tenant_update" ON "public"."support_cases"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"())
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_cases_tenant_delete" ON "public"."support_cases";--> statement-breakpoint
CREATE POLICY "support_cases_tenant_delete" ON "public"."support_cases"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
ALTER TABLE "public"."support_case_number_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_number_counters_tenant_select" ON "public"."support_case_number_counters";--> statement-breakpoint
CREATE POLICY "support_case_number_counters_tenant_select" ON "public"."support_case_number_counters"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_number_counters_tenant_insert" ON "public"."support_case_number_counters";--> statement-breakpoint
CREATE POLICY "support_case_number_counters_tenant_insert" ON "public"."support_case_number_counters"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_number_counters_tenant_update" ON "public"."support_case_number_counters";--> statement-breakpoint
CREATE POLICY "support_case_number_counters_tenant_update" ON "public"."support_case_number_counters"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"())
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_number_counters_tenant_delete" ON "public"."support_case_number_counters";--> statement-breakpoint
CREATE POLICY "support_case_number_counters_tenant_delete" ON "public"."support_case_number_counters"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
ALTER TABLE "public"."support_case_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_messages_tenant_select" ON "public"."support_case_messages";--> statement-breakpoint
CREATE POLICY "support_case_messages_tenant_select" ON "public"."support_case_messages"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_messages_tenant_insert" ON "public"."support_case_messages";--> statement-breakpoint
CREATE POLICY "support_case_messages_tenant_insert" ON "public"."support_case_messages"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_messages_tenant_update" ON "public"."support_case_messages";--> statement-breakpoint
CREATE POLICY "support_case_messages_tenant_update" ON "public"."support_case_messages"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"())
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_messages_tenant_delete" ON "public"."support_case_messages";--> statement-breakpoint
CREATE POLICY "support_case_messages_tenant_delete" ON "public"."support_case_messages"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
ALTER TABLE "public"."support_case_status_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_status_history_tenant_select" ON "public"."support_case_status_history";--> statement-breakpoint
CREATE POLICY "support_case_status_history_tenant_select" ON "public"."support_case_status_history"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_status_history_tenant_insert" ON "public"."support_case_status_history";--> statement-breakpoint
CREATE POLICY "support_case_status_history_tenant_insert" ON "public"."support_case_status_history"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_status_history_tenant_update" ON "public"."support_case_status_history";--> statement-breakpoint
CREATE POLICY "support_case_status_history_tenant_update" ON "public"."support_case_status_history"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"())
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_status_history_tenant_delete" ON "public"."support_case_status_history";--> statement-breakpoint
CREATE POLICY "support_case_status_history_tenant_delete" ON "public"."support_case_status_history"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
ALTER TABLE "public"."support_case_attachments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_attachments_tenant_select" ON "public"."support_case_attachments";--> statement-breakpoint
CREATE POLICY "support_case_attachments_tenant_select" ON "public"."support_case_attachments"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_attachments_tenant_insert" ON "public"."support_case_attachments";--> statement-breakpoint
CREATE POLICY "support_case_attachments_tenant_insert" ON "public"."support_case_attachments"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_attachments_tenant_update" ON "public"."support_case_attachments";--> statement-breakpoint
CREATE POLICY "support_case_attachments_tenant_update" ON "public"."support_case_attachments"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"())
    WITH CHECK ("institution_id" = "app_security"."validated_membership_institution"());--> statement-breakpoint
DROP POLICY IF EXISTS "support_case_attachments_tenant_delete" ON "public"."support_case_attachments";--> statement-breakpoint
CREATE POLICY "support_case_attachments_tenant_delete" ON "public"."support_case_attachments"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = "app_security"."validated_membership_institution"());
