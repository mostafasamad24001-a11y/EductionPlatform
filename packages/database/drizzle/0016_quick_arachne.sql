CREATE TABLE "grade_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"grade_item_id" uuid NOT NULL,
	"offering_enrollment_id" uuid NOT NULL,
	"points" numeric(10, 2),
	"source_attempt_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"updated_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grade_entries_points_non_negative_check" CHECK ("grade_entries"."points" IS NULL OR ("grade_entries"."points" >= 0.00 AND "grade_entries"."points" <= 99999999.99)),
	CONSTRAINT "grade_entries_source_attempt_requires_points_check" CHECK ("grade_entries"."source_attempt_id" IS NULL OR "grade_entries"."points" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "grade_entry_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"grade_item_id" uuid NOT NULL,
	"offering_enrollment_id" uuid NOT NULL,
	"grade_entry_id" uuid NOT NULL,
	"action" text NOT NULL,
	"change_origin" text NOT NULL,
	"points_before" numeric(10, 2),
	"points_after" numeric(10, 2),
	"source_attempt_id_before" uuid,
	"source_attempt_id_after" uuid,
	"actor_membership_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grade_entry_history_action_check" CHECK ("grade_entry_history"."action" IN ('created','updated','cleared')),
	CONSTRAINT "grade_entry_history_origin_check" CHECK ("grade_entry_history"."change_origin" IN ('manual','assessment_sync')),
	CONSTRAINT "grade_entry_history_points_before_non_negative_check" CHECK ("grade_entry_history"."points_before" IS NULL OR ("grade_entry_history"."points_before" >= 0.00 AND "grade_entry_history"."points_before" <= 99999999.99)),
	CONSTRAINT "grade_entry_history_points_after_non_negative_check" CHECK ("grade_entry_history"."points_after" IS NULL OR ("grade_entry_history"."points_after" >= 0.00 AND "grade_entry_history"."points_after" <= 99999999.99)),
	CONSTRAINT "grade_entry_history_source_before_requires_points_check" CHECK ("grade_entry_history"."source_attempt_id_before" IS NULL OR "grade_entry_history"."points_before" IS NOT NULL),
	CONSTRAINT "grade_entry_history_source_after_requires_points_check" CHECK ("grade_entry_history"."source_attempt_id_after" IS NULL OR "grade_entry_history"."points_after" IS NOT NULL),
	CONSTRAINT "grade_entry_history_cleared_state_check" CHECK ("grade_entry_history"."action" <> 'cleared' OR ("grade_entry_history"."points_after" IS NULL AND "grade_entry_history"."source_attempt_id_after" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "grade_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"name" text NOT NULL,
	"source_type" text NOT NULL,
	"source_assessment_id" uuid,
	"max_points" numeric(10, 2) NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"updated_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grade_items_status_check" CHECK ("grade_items"."status" IN ('draft','released','archived')),
	CONSTRAINT "grade_items_source_type_check" CHECK ("grade_items"."source_type" IN ('manual','assessment')),
	CONSTRAINT "grade_items_source_consistency_check" CHECK (("grade_items"."source_type" = 'manual' AND "grade_items"."source_assessment_id" IS NULL) OR ("grade_items"."source_type" = 'assessment' AND "grade_items"."source_assessment_id" IS NOT NULL)),
	CONSTRAINT "grade_items_name_length_check" CHECK (char_length(btrim("grade_items"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "grade_items_max_points_positive_check" CHECK ("grade_items"."max_points" >= 0.01 AND "grade_items"."max_points" <= 99999999.99)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "grade_entries_institution_id_unique" ON "grade_entries" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "grade_entries_item_enrollment_unique" ON "grade_entries" USING btree ("institution_id","subject_offering_id","grade_item_id","offering_enrollment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "grade_entries_scope_id_unique" ON "grade_entries" USING btree ("institution_id","subject_offering_id","grade_item_id","offering_enrollment_id","id");--> statement-breakpoint
CREATE INDEX "grade_entries_institution_enrollment_idx" ON "grade_entries" USING btree ("institution_id","subject_offering_id","offering_enrollment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "grade_entry_history_institution_id_unique" ON "grade_entry_history" USING btree ("institution_id","id");--> statement-breakpoint
CREATE INDEX "grade_entry_history_grade_item_occurred_idx" ON "grade_entry_history" USING btree ("institution_id","grade_item_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "grade_entry_history_grade_entry_occurred_idx" ON "grade_entry_history" USING btree ("institution_id","grade_entry_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "grade_items_institution_id_unique" ON "grade_items" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "grade_items_institution_offering_id_unique" ON "grade_items" USING btree ("institution_id","subject_offering_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "grade_items_source_assessment_unique" ON "grade_items" USING btree ("institution_id","source_assessment_id") WHERE "grade_items"."source_assessment_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempts_institution_offering_enrollment_id_unique" ON "assessment_attempts" USING btree ("institution_id","subject_offering_id","offering_enrollment_id","id");--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_institution_item_fk" FOREIGN KEY ("institution_id","subject_offering_id","grade_item_id") REFERENCES "public"."grade_items"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_institution_enrollment_fk" FOREIGN KEY ("institution_id","subject_offering_id","offering_enrollment_id") REFERENCES "public"."offering_enrollments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_source_attempt_fk" FOREIGN KEY ("institution_id","subject_offering_id","offering_enrollment_id","source_attempt_id") REFERENCES "public"."assessment_attempts"("institution_id","subject_offering_id","offering_enrollment_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_institution_creator_fk" FOREIGN KEY ("institution_id","created_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_institution_updater_fk" FOREIGN KEY ("institution_id","updated_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entry_history" ADD CONSTRAINT "grade_entry_history_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entry_history" ADD CONSTRAINT "grade_entry_history_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entry_history" ADD CONSTRAINT "grade_entry_history_grade_entry_fk" FOREIGN KEY ("institution_id","subject_offering_id","grade_item_id","offering_enrollment_id","grade_entry_id") REFERENCES "public"."grade_entries"("institution_id","subject_offering_id","grade_item_id","offering_enrollment_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entry_history" ADD CONSTRAINT "grade_entry_history_source_attempt_before_fk" FOREIGN KEY ("institution_id","subject_offering_id","offering_enrollment_id","source_attempt_id_before") REFERENCES "public"."assessment_attempts"("institution_id","subject_offering_id","offering_enrollment_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entry_history" ADD CONSTRAINT "grade_entry_history_source_attempt_after_fk" FOREIGN KEY ("institution_id","subject_offering_id","offering_enrollment_id","source_attempt_id_after") REFERENCES "public"."assessment_attempts"("institution_id","subject_offering_id","offering_enrollment_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entry_history" ADD CONSTRAINT "grade_entry_history_actor_fk" FOREIGN KEY ("institution_id","actor_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_items" ADD CONSTRAINT "grade_items_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_items" ADD CONSTRAINT "grade_items_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_items" ADD CONSTRAINT "grade_items_institution_source_assessment_fk" FOREIGN KEY ("institution_id","subject_offering_id","source_assessment_id") REFERENCES "public"."assessments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_items" ADD CONSTRAINT "grade_items_institution_creator_fk" FOREIGN KEY ("institution_id","created_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_items" ADD CONSTRAINT "grade_items_institution_updater_fk" FOREIGN KEY ("institution_id","updated_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint