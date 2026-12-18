CREATE TABLE "scheduled_session_recurrence_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"recurrence_rule_id" uuid NOT NULL,
	"recurrence_occurrence_date" date NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ssre_kind_check" CHECK ("scheduled_session_recurrence_exceptions"."kind" IN ('cancelled', 'rescheduled', 'modified', 'deleted'))
);
--> statement-breakpoint
CREATE TABLE "session_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_types_status_check" CHECK ("session_types"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rules" ADD COLUMN "session_type_id" uuid;--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD COLUMN "session_type_id" uuid;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_exceptions" ADD CONSTRAINT "scheduled_session_recurrence_exceptions_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_exceptions" ADD CONSTRAINT "ssre_institution_recurrence_rule_fk" FOREIGN KEY ("institution_id","recurrence_rule_id") REFERENCES "public"."scheduled_session_recurrence_rules"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_types" ADD CONSTRAINT "session_types_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ssre_institution_id_unique" ON "scheduled_session_recurrence_exceptions" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ssre_rule_occurrence_unique" ON "scheduled_session_recurrence_exceptions" USING btree ("institution_id","recurrence_rule_id","recurrence_occurrence_date");--> statement-breakpoint
CREATE UNIQUE INDEX "session_types_institution_id_unique" ON "session_types" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "session_types_name_ci_unique" ON "session_types" USING btree ("institution_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "session_types_code_ci_unique" ON "session_types" USING btree ("institution_id",lower("code")) WHERE "session_types"."code" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "session_types_list_idx" ON "session_types" USING btree ("institution_id","name","id");--> statement-breakpoint
ALTER TABLE "scheduled_session_recurrence_rules" ADD CONSTRAINT "ssrr_institution_session_type_fk" FOREIGN KEY ("institution_id","session_type_id") REFERENCES "public"."session_types"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_sessions" ADD CONSTRAINT "scheduled_sessions_institution_session_type_fk" FOREIGN KEY ("institution_id","session_type_id") REFERENCES "public"."session_types"("institution_id","id") ON DELETE restrict ON UPDATE no action;