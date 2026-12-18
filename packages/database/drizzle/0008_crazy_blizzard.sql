CREATE TABLE "academic_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"institution_membership_id" uuid NOT NULL,
	"academic_cohort_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_enrollments_status_check" CHECK ("academic_enrollments"."status" IN ('active', 'completed', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "offering_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_enrollment_id" uuid NOT NULL,
	"institution_membership_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offering_enrollments_status_check" CHECK ("offering_enrollments"."status" IN ('active', 'completed', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "teaching_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"institution_membership_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "institution_memberships_institution_id_unique" ON "institution_memberships" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_enrollments_institution_id_unique" ON "academic_enrollments" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_enrollments_institution_membership_id_unique" ON "academic_enrollments" USING btree ("institution_id","institution_membership_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_enrollments_membership_cohort_unique" ON "academic_enrollments" USING btree ("institution_id","institution_membership_id","academic_cohort_id");--> statement-breakpoint
CREATE INDEX "academic_enrollments_institution_cohort_idx" ON "academic_enrollments" USING btree ("institution_id","academic_cohort_id");--> statement-breakpoint
CREATE UNIQUE INDEX "offering_enrollments_institution_id_unique" ON "offering_enrollments" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "offering_enrollments_membership_offering_unique" ON "offering_enrollments" USING btree ("institution_id","institution_membership_id","subject_offering_id");--> statement-breakpoint
CREATE INDEX "offering_enrollments_institution_enrollment_idx" ON "offering_enrollments" USING btree ("institution_id","academic_enrollment_id");--> statement-breakpoint
CREATE INDEX "offering_enrollments_institution_offering_idx" ON "offering_enrollments" USING btree ("institution_id","subject_offering_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teaching_assignments_institution_id_unique" ON "teaching_assignments" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "teaching_assignments_membership_offering_unique" ON "teaching_assignments" USING btree ("institution_id","institution_membership_id","subject_offering_id");--> statement-breakpoint
CREATE INDEX "teaching_assignments_institution_offering_idx" ON "teaching_assignments" USING btree ("institution_id","subject_offering_id");--> statement-breakpoint
ALTER TABLE "academic_enrollments" ADD CONSTRAINT "academic_enrollments_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_enrollments" ADD CONSTRAINT "academic_enrollments_institution_membership_fk" FOREIGN KEY ("institution_id","institution_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_enrollments" ADD CONSTRAINT "academic_enrollments_institution_cohort_fk" FOREIGN KEY ("institution_id","academic_cohort_id") REFERENCES "public"."academic_cohorts"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering_enrollments" ADD CONSTRAINT "offering_enrollments_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering_enrollments" ADD CONSTRAINT "offering_enrollments_ownership_fk" FOREIGN KEY ("institution_id","institution_membership_id","academic_enrollment_id") REFERENCES "public"."academic_enrollments"("institution_id","institution_membership_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering_enrollments" ADD CONSTRAINT "offering_enrollments_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teaching_assignments" ADD CONSTRAINT "teaching_assignments_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teaching_assignments" ADD CONSTRAINT "teaching_assignments_institution_membership_fk" FOREIGN KEY ("institution_id","institution_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teaching_assignments" ADD CONSTRAINT "teaching_assignments_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;
