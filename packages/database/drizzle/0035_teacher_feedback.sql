-- 0035_teacher_feedback.sql
-- Prompt 6: Teacher Written Feedback V1
-- Adds canonical feedback home to grade_entries entity

ALTER TABLE "grade_entries" ADD COLUMN "feedback" text;
--> statement-breakpoint
COMMENT ON COLUMN "grade_entries"."feedback" IS 'Teacher written feedback for the associated submission; may be empty; student-visible after grade release per release model';