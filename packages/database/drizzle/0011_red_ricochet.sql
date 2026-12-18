CREATE TABLE "rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"building" text,
	"floor" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rooms_status_check" CHECK ("rooms"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rules" ADD COLUMN "room_id" uuid;--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD COLUMN "room_id" uuid;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rooms_institution_id_unique" ON "rooms" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "rooms_name_ci_unique" ON "rooms" USING btree ("institution_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "rooms_code_ci_unique" ON "rooms" USING btree ("institution_id",lower("code")) WHERE "rooms"."code" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "rooms_list_idx" ON "rooms" USING btree ("institution_id","name","id");--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rules" ADD CONSTRAINT "ssrr_institution_room_fk" FOREIGN KEY ("institution_id","room_id") REFERENCES "public"."rooms"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD CONSTRAINT "scheduled_sessions_institution_room_fk" FOREIGN KEY ("institution_id","room_id") REFERENCES "public"."rooms"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduled_sessions_room_conflict_idx" ON "scheduled_sessions" USING btree ("institution_id","room_id","date","start_time") WHERE "scheduled_sessions"."room_id" IS NOT NULL AND "scheduled_sessions"."status" = 'scheduled';