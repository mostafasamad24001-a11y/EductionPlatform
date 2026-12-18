CREATE TABLE "assignment_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"offering_enrollment_id" uuid NOT NULL,
	"text_content" text NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_submissions_text_length_check" CHECK (char_length(btrim("assignment_submissions"."text_content")) BETWEEN 1 AND 20000)
);
--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"title" text NOT NULL,
	"instructions" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"opens_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"created_by_membership_id" uuid NOT NULL,
	"updated_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignments_status_check" CHECK ("assignments"."status" IN ('draft','published','archived')),
	CONSTRAINT "assignments_title_length_check" CHECK (char_length(btrim("assignments"."title")) BETWEEN 1 AND 200),
	CONSTRAINT "assignments_instructions_length_check" CHECK ("assignments"."instructions" IS NULL OR char_length("assignments"."instructions") <= 20000),
	CONSTRAINT "assignments_open_due_check" CHECK ("assignments"."opens_at" IS NULL OR "assignments"."due_at" IS NULL OR "assignments"."opens_at" <= "assignments"."due_at"),
	CONSTRAINT "assignments_due_close_check" CHECK ("assignments"."due_at" IS NULL OR "assignments"."closes_at" IS NULL OR "assignments"."due_at" <= "assignments"."closes_at"),
	CONSTRAINT "assignments_open_close_check" CHECK ("assignments"."opens_at" IS NULL OR "assignments"."closes_at" IS NULL OR "assignments"."opens_at" < "assignments"."closes_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_institution_id_unique" ON "assignments" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_institution_offering_id_unique" ON "assignments" USING btree ("institution_id","subject_offering_id","id");--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_institution_assignment_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id","assignment_id") REFERENCES "public"."assignments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_institution_enrollment_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id","offering_enrollment_id") REFERENCES "public"."offering_enrollments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_institution_creator_fk" FOREIGN KEY ("institution_id","created_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_institution_updater_fk" FOREIGN KEY ("institution_id","updated_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_submissions_institution_id_unique" ON "assignment_submissions" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_submissions_assignment_enrollment_unique" ON "assignment_submissions" USING btree ("institution_id","assignment_id","offering_enrollment_id");--> statement-breakpoint
CREATE INDEX "assignment_submissions_enrollment_assignment_idx" ON "assignment_submissions" USING btree ("institution_id","offering_enrollment_id","assignment_id");--> statement-breakpoint
CREATE INDEX "assignments_manage_list_idx" ON "assignments" USING btree ("institution_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "assignments_student_list_idx" ON "assignments" USING btree ("institution_id","subject_offering_id","due_at","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "assignments"."status" IN ('published','archived');
