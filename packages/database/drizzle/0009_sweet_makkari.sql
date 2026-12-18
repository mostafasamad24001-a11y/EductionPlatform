CREATE TABLE "scheduled_session_teachers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"scheduled_session_id" uuid NOT NULL,
	"institution_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scheduled_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"date" date NOT NULL,
	"start_time" time(0) NOT NULL,
	"end_time" time(0) NOT NULL,
	"location" text,
	"notes" text,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduled_sessions_status_check" CHECK ("scheduled_sessions"."status" IN ('scheduled', 'cancelled')),
	CONSTRAINT "scheduled_sessions_time_check" CHECK ("scheduled_sessions"."start_time" < "scheduled_sessions"."end_time")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_sessions_institution_id_unique" ON "scheduled_sessions" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_sessions_offering_date_time_unique" ON "scheduled_sessions" USING btree ("institution_id","subject_offering_id","date","start_time");--> statement-breakpoint
CREATE INDEX "scheduled_sessions_institution_date_idx" ON "scheduled_sessions" USING btree ("institution_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_session_teachers_institution_id_unique" ON "scheduled_session_teachers" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_session_teachers_session_membership_unique" ON "scheduled_session_teachers" USING btree ("institution_id","scheduled_session_id","institution_membership_id");--> statement-breakpoint
CREATE INDEX "scheduled_session_teachers_institution_membership_idx" ON "scheduled_session_teachers" USING btree ("institution_id","institution_membership_id");--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD CONSTRAINT "scheduled_sessions_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD CONSTRAINT "scheduled_sessions_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_teachers" ADD CONSTRAINT "scheduled_session_teachers_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_teachers" ADD CONSTRAINT "sst_institution_session_fk" FOREIGN KEY ("institution_id","scheduled_session_id") REFERENCES "public"."scheduled_sessions"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_teachers" ADD CONSTRAINT "sst_institution_membership_fk" FOREIGN KEY ("institution_id","institution_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;
