CREATE TABLE "academic_years" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_years_date_check" CHECK ("academic_years"."start_date" <= "academic_years"."end_date"),
	CONSTRAINT "academic_years_status_check" CHECK ("academic_years"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "academic_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_terms_date_check" CHECK ("academic_terms"."start_date" <= "academic_terms"."end_date"),
	CONSTRAINT "academic_terms_sequence_check" CHECK ("academic_terms"."sequence" > 0),
	CONSTRAINT "academic_terms_status_check" CHECK ("academic_terms"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "academic_programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_programs_status_check" CHECK ("academic_programs"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "academic_levels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_program_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_levels_sequence_check" CHECK ("academic_levels"."sequence" > 0),
	CONSTRAINT "academic_levels_status_check" CHECK ("academic_levels"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "academic_cohorts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"academic_program_id" uuid,
	"academic_level_id" uuid,
	"parent_cohort_id" uuid,
	"name" text NOT NULL,
	"capacity" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_cohorts_capacity_check" CHECK ("academic_cohorts"."capacity" IS NULL OR "academic_cohorts"."capacity" > 0),
	CONSTRAINT "academic_cohorts_program_level_check" CHECK ("academic_cohorts"."academic_level_id" IS NULL OR "academic_cohorts"."academic_program_id" IS NOT NULL),
	CONSTRAINT "academic_cohorts_status_check" CHECK ("academic_cohorts"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subjects_status_check" CHECK ("subjects"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "subject_offerings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"academic_term_id" uuid NOT NULL,
	"academic_cohort_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subject_offerings_status_check" CHECK ("subject_offerings"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
ALTER TABLE "academic_years" ADD CONSTRAINT "academic_years_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_terms" ADD CONSTRAINT "academic_terms_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_programs" ADD CONSTRAINT "academic_programs_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_levels" ADD CONSTRAINT "academic_levels_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_cohorts" ADD CONSTRAINT "academic_cohorts_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_offerings" ADD CONSTRAINT "subject_offerings_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "academic_years_institution_name_unique" ON "academic_years" USING btree ("institution_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_years_institution_id_unique" ON "academic_years" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_years_institution_status_start_idx" ON "academic_years" USING btree ("institution_id","status","start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_terms_year_sequence_unique" ON "academic_terms" USING btree ("academic_year_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_terms_institution_year_name_unique" ON "academic_terms" USING btree ("institution_id","academic_year_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_terms_institution_id_unique" ON "academic_terms" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_programs_institution_name_unique" ON "academic_programs" USING btree ("institution_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_programs_institution_id_unique" ON "academic_programs" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_programs_code_ci_idx" ON "academic_programs" USING btree ("institution_id",lower("code")) WHERE "academic_programs"."code" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "academic_levels_program_sequence_unique" ON "academic_levels" USING btree ("academic_program_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_levels_institution_program_name_unique" ON "academic_levels" USING btree ("institution_id","academic_program_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_levels_institution_id_unique" ON "academic_levels" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_levels_institution_program_id_unique" ON "academic_levels" USING btree ("institution_id","academic_program_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_cohorts_institution_id_unique" ON "academic_cohorts" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "academic_cohorts_unique_with_level" ON "academic_cohorts" USING btree ("institution_id","academic_year_id","academic_program_id","academic_level_id","name") WHERE "academic_cohorts"."academic_program_id" IS NOT NULL AND "academic_cohorts"."academic_level_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "academic_cohorts_unique_program_only" ON "academic_cohorts" USING btree ("institution_id","academic_year_id","academic_program_id","name") WHERE "academic_cohorts"."academic_program_id" IS NOT NULL AND "academic_cohorts"."academic_level_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "academic_cohorts_unique_flat" ON "academic_cohorts" USING btree ("institution_id","academic_year_id","name") WHERE "academic_cohorts"."academic_program_id" IS NULL AND "academic_cohorts"."academic_level_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "academic_cohorts_parent_idx" ON "academic_cohorts" USING btree ("parent_cohort_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subjects_institution_name_unique" ON "subjects" USING btree ("institution_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "subjects_institution_id_unique" ON "subjects" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "subjects_code_ci_idx" ON "subjects" USING btree ("institution_id",lower("code")) WHERE "subjects"."code" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "subject_offerings_institution_term_subject_cohort_unique" ON "subject_offerings" USING btree ("institution_id","academic_term_id","subject_id","academic_cohort_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subject_offerings_institution_id_unique" ON "subject_offerings" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "subject_offerings_institution_term_status_idx" ON "subject_offerings" USING btree ("institution_id","academic_term_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "subject_offerings_subject_term_idx" ON "subject_offerings" USING btree ("subject_id","academic_term_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subject_offerings_cohort_status_idx" ON "subject_offerings" USING btree ("academic_cohort_id","status");--> statement-breakpoint
ALTER TABLE "academic_terms" ADD CONSTRAINT "academic_terms_institution_year_fk" FOREIGN KEY ("institution_id","academic_year_id") REFERENCES "public"."academic_years"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_levels" ADD CONSTRAINT "academic_levels_institution_program_fk" FOREIGN KEY ("institution_id","academic_program_id") REFERENCES "public"."academic_programs"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_cohorts" ADD CONSTRAINT "academic_cohorts_institution_year_fk" FOREIGN KEY ("institution_id","academic_year_id") REFERENCES "public"."academic_years"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_cohorts" ADD CONSTRAINT "academic_cohorts_institution_program_fk" FOREIGN KEY ("institution_id","academic_program_id") REFERENCES "public"."academic_programs"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_cohorts" ADD CONSTRAINT "academic_cohorts_institution_program_level_fk" FOREIGN KEY ("institution_id","academic_program_id","academic_level_id") REFERENCES "public"."academic_levels"("institution_id","academic_program_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_cohorts" ADD CONSTRAINT "academic_cohorts_parent_fk" FOREIGN KEY ("institution_id","parent_cohort_id") REFERENCES "public"."academic_cohorts"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_offerings" ADD CONSTRAINT "subject_offerings_institution_subject_fk" FOREIGN KEY ("institution_id","subject_id") REFERENCES "public"."subjects"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_offerings" ADD CONSTRAINT "subject_offerings_institution_term_fk" FOREIGN KEY ("institution_id","academic_term_id") REFERENCES "public"."academic_terms"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_offerings" ADD CONSTRAINT "subject_offerings_institution_cohort_fk" FOREIGN KEY ("institution_id","academic_cohort_id") REFERENCES "public"."academic_cohorts"("institution_id","id") ON DELETE restrict ON UPDATE no action;
