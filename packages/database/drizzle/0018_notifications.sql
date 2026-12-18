CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"event_type" varchar(100) NOT NULL,
	"title" varchar(255) NOT NULL,
	"body" text NOT NULL,
	"target_path" varchar(255) NOT NULL,
	"actor_membership_id" uuid,
	"source_entity_type" varchar(50) NOT NULL,
	"source_entity_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_event_type_length_check" CHECK (char_length("notifications"."event_type") >= 1 AND char_length("notifications"."event_type") <= 100),
	CONSTRAINT "notifications_title_length_check" CHECK (char_length("notifications"."title") >= 1 AND char_length("notifications"."title") <= 255),
	CONSTRAINT "notifications_body_length_check" CHECK (char_length("notifications"."body") >= 1 AND char_length("notifications"."body") <= 1000),
	CONSTRAINT "notifications_target_path_length_check" CHECK (char_length("notifications"."target_path") >= 1 AND char_length("notifications"."target_path") <= 255),
	CONSTRAINT "notifications_source_entity_type_length_check" CHECK (char_length("notifications"."source_entity_type") >= 1 AND char_length("notifications"."source_entity_type") <= 50)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_institution_id_unique" ON "notifications" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_institution_source_unique" ON "notifications" USING btree ("institution_id","source_entity_type","source_entity_id","event_type");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_fk" FOREIGN KEY ("institution_id","actor_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE TABLE "notification_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"notification_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_recipients_read_at_check" CHECK ("notification_recipients"."read_at" IS NULL OR "notification_recipients"."read_at" >= "notification_recipients"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "notification_recipients_notification_membership_unique" ON "notification_recipients" USING btree ("notification_id","membership_id");--> statement-breakpoint
CREATE INDEX "notification_recipients_membership_notification_idx" ON "notification_recipients" USING btree ("institution_id","membership_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notification_recipients_membership_unread_count_idx" ON "notification_recipients" USING btree ("institution_id","membership_id") WHERE "notification_recipients"."read_at" IS NULL;--> statement-breakpoint
ALTER TABLE "notification_recipients" ADD CONSTRAINT "notification_recipients_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_recipients" ADD CONSTRAINT "notification_recipients_notification_fk" FOREIGN KEY ("institution_id","notification_id") REFERENCES "public"."notifications"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_recipients" ADD CONSTRAINT "notification_recipients_membership_fk" FOREIGN KEY ("institution_id","membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;
