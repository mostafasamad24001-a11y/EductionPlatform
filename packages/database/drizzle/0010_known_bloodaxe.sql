CREATE TABLE "scheduled_session_recurrence_rule_teachers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"recurrence_rule_id" uuid NOT NULL,
	"institution_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scheduled_session_recurrence_rule_weekdays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"recurrence_rule_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ssrrw_weekday_check" CHECK ("scheduled_session_recurrence_rule_weekdays"."weekday" BETWEEN 1 AND 7)
);
--> statement-breakpoint
CREATE TABLE "scheduled_session_recurrence_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"frequency" text DEFAULT 'weekly' NOT NULL,
	"interval_weeks" integer NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"occurrence_count" integer,
	"start_time" time(0) NOT NULL,
	"end_time" time(0) NOT NULL,
	"location" text,
	"notes" text,
	"generated_occurrence_count" integer NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ssrr_frequency_check" CHECK ("scheduled_session_recurrence_rules"."frequency" = 'weekly'),
	CONSTRAINT "ssrr_interval_weeks_check" CHECK ("scheduled_session_recurrence_rules"."interval_weeks" BETWEEN 1 AND 4),
	CONSTRAINT "ssrr_time_check" CHECK ("scheduled_session_recurrence_rules"."start_time" < "scheduled_session_recurrence_rules"."end_time"),
	CONSTRAINT "ssrr_termination_check" CHECK (("scheduled_session_recurrence_rules"."ends_on" IS NULL) <> ("scheduled_session_recurrence_rules"."occurrence_count" IS NULL)),
	CONSTRAINT "ssrr_ends_on_check" CHECK ("scheduled_session_recurrence_rules"."ends_on" IS NULL OR ("scheduled_session_recurrence_rules"."ends_on" >= "scheduled_session_recurrence_rules"."starts_on" AND ("scheduled_session_recurrence_rules"."ends_on" - "scheduled_session_recurrence_rules"."starts_on") <= 365)),
	CONSTRAINT "ssrr_occurrence_count_check" CHECK ("scheduled_session_recurrence_rules"."occurrence_count" IS NULL OR "scheduled_session_recurrence_rules"."occurrence_count" BETWEEN 1 AND 64),
	CONSTRAINT "ssrr_generated_count_check" CHECK ("scheduled_session_recurrence_rules"."generated_occurrence_count" BETWEEN 1 AND 64)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ssrr_institution_id_unique" ON "scheduled_session_recurrence_rules" USING btree ("institution_id","id");--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD COLUMN "recurrence_rule_id" uuid;--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD COLUMN "recurrence_occurrence_date" date;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rule_teachers" ADD CONSTRAINT "scheduled_session_recurrence_rule_teachers_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rule_teachers" ADD CONSTRAINT "ssrrt_institution_rule_fk" FOREIGN KEY ("institution_id","recurrence_rule_id") REFERENCES "public"."scheduled_session_recurrence_rules"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rule_teachers" ADD CONSTRAINT "ssrrt_institution_membership_fk" FOREIGN KEY ("institution_id","institution_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rule_weekdays" ADD CONSTRAINT "scheduled_session_recurrence_rule_weekdays_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rule_weekdays" ADD CONSTRAINT "ssrrw_institution_rule_fk" FOREIGN KEY ("institution_id","recurrence_rule_id") REFERENCES "public"."scheduled_session_recurrence_rules"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rules" ADD CONSTRAINT "scheduled_session_recurrence_rules_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rules" ADD CONSTRAINT "ssrr_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ssrrt_institution_id_unique" ON "scheduled_session_recurrence_rule_teachers" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ssrrt_rule_membership_unique" ON "scheduled_session_recurrence_rule_teachers" USING btree ("institution_id","recurrence_rule_id","institution_membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ssrrw_institution_id_unique" ON "scheduled_session_recurrence_rule_weekdays" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ssrrw_rule_weekday_unique" ON "scheduled_session_recurrence_rule_weekdays" USING btree ("institution_id","recurrence_rule_id","weekday");--> statement-breakpoint
CREATE UNIQUE INDEX "ssrr_institution_idempotency_key_unique" ON "scheduled_session_recurrence_rules" USING btree ("institution_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "ssrr_list_idx" ON "scheduled_session_recurrence_rules" USING btree ("institution_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD CONSTRAINT "scheduled_sessions_institution_recurrence_rule_fk" FOREIGN KEY ("institution_id","recurrence_rule_id") REFERENCES "public"."scheduled_session_recurrence_rules"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_sessions_recurrence_rule_occurrence_unique" ON "scheduled_sessions" USING btree ("institution_id","recurrence_rule_id","recurrence_occurrence_date");--> statement-breakpoint
CREATE INDEX "scheduled_sessions_recurrence_rule_idx" ON "scheduled_sessions" USING btree ("institution_id","recurrence_rule_id");--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD CONSTRAINT "scheduled_sessions_recurrence_origin_pair_check" CHECK (("scheduled_sessions"."recurrence_rule_id" IS NULL AND "scheduled_sessions"."recurrence_occurrence_date" IS NULL) OR ("scheduled_sessions"."recurrence_rule_id" IS NOT NULL AND "scheduled_sessions"."recurrence_occurrence_date" IS NOT NULL));
