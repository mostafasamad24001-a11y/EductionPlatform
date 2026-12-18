CREATE TABLE "assessment_attempt_answer_choices" (
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"attempt_answer_id" uuid NOT NULL,
	"choice_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_attempt_answer_choices_pk" PRIMARY KEY("institution_id","attempt_answer_id","choice_id")
);
--> statement-breakpoint
CREATE TABLE "assessment_attempt_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"boolean_answer" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"offering_enrollment_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"question_order" jsonb NOT NULL,
	"score" numeric(10, 2),
	"max_score" numeric(10, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_attempts_status_check" CHECK ("assessment_attempts"."status" IN ('in_progress','submitted')),
	CONSTRAINT "assessment_attempts_attempt_number_check" CHECK ("assessment_attempts"."attempt_number" >= 1),
	CONSTRAINT "assessment_attempts_state_check" CHECK (("assessment_attempts"."status" = 'in_progress' AND "assessment_attempts"."submitted_at" IS NULL AND "assessment_attempts"."score" IS NULL AND "assessment_attempts"."max_score" IS NULL) OR ("assessment_attempts"."status" = 'submitted' AND "assessment_attempts"."submitted_at" IS NOT NULL AND "assessment_attempts"."score" IS NOT NULL AND "assessment_attempts"."max_score" IS NOT NULL)),
	CONSTRAINT "assessment_attempts_score_non_negative_check" CHECK ("assessment_attempts"."score" IS NULL OR "assessment_attempts"."score" >= 0),
	CONSTRAINT "assessment_attempts_max_score_positive_check" CHECK ("assessment_attempts"."max_score" IS NULL OR "assessment_attempts"."max_score" > 0),
	CONSTRAINT "assessment_attempts_score_le_max_check" CHECK ("assessment_attempts"."score" IS NULL OR "assessment_attempts"."max_score" IS NULL OR "assessment_attempts"."score" <= "assessment_attempts"."max_score"),
	CONSTRAINT "assessment_attempts_expiry_after_start_check" CHECK ("assessment_attempts"."expires_at" IS NULL OR "assessment_attempts"."expires_at" > "assessment_attempts"."started_at")
);
--> statement-breakpoint
CREATE TABLE "assessment_question_choices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"text" text NOT NULL,
	"sequence" integer NOT NULL,
	"is_correct" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_question_choices_text_length_check" CHECK (char_length(btrim("assessment_question_choices"."text")) BETWEEN 1 AND 500),
	CONSTRAINT "assessment_question_choices_sequence_positive_check" CHECK ("assessment_question_choices"."sequence" >= 1)
);
--> statement-breakpoint
CREATE TABLE "assessment_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"question_type" text NOT NULL,
	"text" text NOT NULL,
	"points" numeric(8, 2) NOT NULL,
	"sequence" integer NOT NULL,
	"correct_boolean" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessments_questions_text_length_check" CHECK (char_length(btrim("assessment_questions"."text")) BETWEEN 1 AND 2000),
	CONSTRAINT "assessment_questions_points_check" CHECK ("assessment_questions"."points" >= 0.01 AND "assessment_questions"."points" <= 1000.00),
	CONSTRAINT "assessment_questions_sequence_positive_check" CHECK ("assessment_questions"."sequence" >= 1),
	CONSTRAINT "assessment_questions_true_false_correct_boolean_check" CHECK (("assessment_questions"."question_type" = 'true_false' AND "assessment_questions"."correct_boolean" IS NOT NULL) OR ("assessment_questions"."question_type" IN ('single_choice','multiple_choice') AND "assessment_questions"."correct_boolean" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"title" text NOT NULL,
	"instructions" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"opens_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"time_limit_minutes" integer,
	"max_attempts" integer DEFAULT 1 NOT NULL,
	"shuffle_questions" boolean DEFAULT false NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"updated_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessments_status_check" CHECK ("assessments"."status" IN ('draft','published','archived')),
	CONSTRAINT "assessments_title_length_check" CHECK (char_length(btrim("assessments"."title")) BETWEEN 1 AND 200),
	CONSTRAINT "assessments_instructions_length_check" CHECK ("assessments"."instructions" IS NULL OR char_length("assessments"."instructions") <= 20000),
	CONSTRAINT "assessments_time_limit_check" CHECK ("assessments"."time_limit_minutes" IS NULL OR ("assessments"."time_limit_minutes" BETWEEN 1 AND 480)),
	CONSTRAINT "assessments_max_attempts_check" CHECK ("assessments"."max_attempts" BETWEEN 1 AND 10),
	CONSTRAINT "assessments_open_due_check" CHECK ("assessments"."opens_at" IS NULL OR "assessments"."due_at" IS NULL OR "assessments"."opens_at" <= "assessments"."due_at"),
	CONSTRAINT "assessments_due_close_check" CHECK ("assessments"."due_at" IS NULL OR "assessments"."closes_at" IS NULL OR "assessments"."due_at" <= "assessments"."closes_at"),
	CONSTRAINT "assessments_open_close_check" CHECK ("assessments"."opens_at" IS NULL OR "assessments"."closes_at" IS NULL OR "assessments"."opens_at" < "assessments"."closes_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempt_answer_choices_choice_idx" ON "assessment_attempt_answer_choices" USING btree ("institution_id","choice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempt_answers_institution_id_unique" ON "assessment_attempt_answers" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempt_answers_institution_offering_assessment_question_id_unique" ON "assessment_attempt_answers" USING btree ("institution_id","subject_offering_id","assessment_id","question_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempt_answers_attempt_question_unique" ON "assessment_attempt_answers" USING btree ("institution_id","attempt_id","question_id");--> statement-breakpoint
CREATE INDEX "assessment_attempt_answers_attempt_idx" ON "assessment_attempt_answers" USING btree ("institution_id","attempt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempts_institution_id_unique" ON "assessment_attempts" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempts_institution_offering_assessment_id_unique" ON "assessment_attempts" USING btree ("institution_id","subject_offering_id","assessment_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempts_assessment_enrollment_attempt_number_unique" ON "assessment_attempts" USING btree ("institution_id","assessment_id","offering_enrollment_id","attempt_number");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_attempts_in_progress_unique" ON "assessment_attempts" USING btree ("institution_id","assessment_id","offering_enrollment_id") WHERE "assessment_attempts"."status" = 'in_progress';--> statement-breakpoint
CREATE INDEX "assessment_attempts_institution_assessment_enrollment_idx" ON "assessment_attempts" USING btree ("institution_id","assessment_id","offering_enrollment_id");--> statement-breakpoint
CREATE INDEX "assessment_attempts_institution_assessment_status_idx" ON "assessment_attempts" USING btree ("institution_id","assessment_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_question_choices_institution_id_unique" ON "assessment_question_choices" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_question_choices_institution_offering_assessment_question_id_unique" ON "assessment_question_choices" USING btree ("institution_id","subject_offering_id","assessment_id","question_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_question_choices_institution_question_sequence_unique" ON "assessment_question_choices" USING btree ("institution_id","question_id","sequence");--> statement-breakpoint
CREATE INDEX "assessment_question_choices_correct_idx" ON "assessment_question_choices" USING btree ("institution_id","question_id") WHERE "assessment_question_choices"."is_correct" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_questions_institution_id_unique" ON "assessment_questions" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_questions_institution_offering_assessment_id_unique" ON "assessment_questions" USING btree ("institution_id","subject_offering_id","assessment_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_questions_institution_assessment_sequence_unique" ON "assessment_questions" USING btree ("institution_id","assessment_id","sequence");--> statement-breakpoint
CREATE INDEX "assessment_questions_institution_assessment_idx" ON "assessment_questions" USING btree ("institution_id","assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessments_institution_id_unique" ON "assessments" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessments_institution_offering_id_unique" ON "assessments" USING btree ("institution_id","subject_offering_id","id");--> statement-breakpoint
CREATE INDEX "assessments_institution_created_at_idx" ON "assessments" USING btree ("institution_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "assessments_institution_offering_due_at_idx" ON "assessments" USING btree ("institution_id","subject_offering_id","due_at","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "assessments"."status" IN ('published','archived');--> statement-breakpoint
ALTER TABLE "assessment_attempt_answer_choices" ADD CONSTRAINT "assessment_attempt_answer_choices_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempt_answer_choices" ADD CONSTRAINT "assessment_attempt_answer_choices_answer_fk" FOREIGN KEY ("institution_id","subject_offering_id","assessment_id","question_id","attempt_answer_id") REFERENCES "public"."assessment_attempt_answers"("institution_id","subject_offering_id","assessment_id","question_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempt_answer_choices" ADD CONSTRAINT "assessment_attempt_answer_choices_choice_fk" FOREIGN KEY ("institution_id","subject_offering_id","assessment_id","question_id","choice_id") REFERENCES "public"."assessment_question_choices"("institution_id","subject_offering_id","assessment_id","question_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempt_answers" ADD CONSTRAINT "assessment_attempt_answers_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempt_answers" ADD CONSTRAINT "assessment_attempt_answers_attempt_fk" FOREIGN KEY ("institution_id","subject_offering_id","assessment_id","attempt_id") REFERENCES "public"."assessment_attempts"("institution_id","subject_offering_id","assessment_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempt_answers" ADD CONSTRAINT "assessment_attempt_answers_question_fk" FOREIGN KEY ("institution_id","subject_offering_id","assessment_id","question_id") REFERENCES "public"."assessment_questions"("institution_id","subject_offering_id","assessment_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_institution_assessment_fk" FOREIGN KEY ("institution_id","subject_offering_id","assessment_id") REFERENCES "public"."assessments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_institution_offering_enrollment_fk" FOREIGN KEY ("institution_id","subject_offering_id","offering_enrollment_id") REFERENCES "public"."offering_enrollments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_question_choices" ADD CONSTRAINT "assessment_question_choices_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_question_choices" ADD CONSTRAINT "assessment_question_choices_institution_question_fk" FOREIGN KEY ("institution_id","subject_offering_id","assessment_id","question_id") REFERENCES "public"."assessment_questions"("institution_id","subject_offering_id","assessment_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_questions" ADD CONSTRAINT "assessment_questions_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_questions" ADD CONSTRAINT "assessment_questions_institution_offering_assessment_fk" FOREIGN KEY ("institution_id","subject_offering_id","assessment_id") REFERENCES "public"."assessments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_institution_creator_fk" FOREIGN KEY ("institution_id","created_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_institution_updater_fk" FOREIGN KEY ("institution_id","updated_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint