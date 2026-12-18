import {
  foreignKey,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { assessment_question_choices } from "./assessment-question-choices.js";
import { assessment_attempt_answers } from "./assessment-attempt-answers.js";

export const assessment_attempt_answer_choices = pgTable(
  "assessment_attempt_answer_choices",
  {
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    assessment_id: uuid("assessment_id").notNull(),
    question_id: uuid("question_id").notNull(),
    attempt_answer_id: uuid("attempt_answer_id").notNull(),
    choice_id: uuid("choice_id").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.institution_id, table.attempt_answer_id, table.choice_id],
      name: "assessment_attempt_answer_choices_pk",
    }),
    uniqueIndex("assessment_attempt_answer_choices_choice_idx").on(
      table.institution_id,
      table.choice_id,
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "assessment_attempt_answer_choices_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.assessment_id,
        table.question_id,
        table.attempt_answer_id,
      ],
      foreignColumns: [
        assessment_attempt_answers.institution_id,
        assessment_attempt_answers.subject_offering_id,
        assessment_attempt_answers.assessment_id,
        assessment_attempt_answers.question_id,
        assessment_attempt_answers.id,
      ],
      name: "assessment_attempt_answer_choices_answer_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.assessment_id,
        table.question_id,
        table.choice_id,
      ],
      foreignColumns: [
        assessment_question_choices.institution_id,
        assessment_question_choices.subject_offering_id,
        assessment_question_choices.assessment_id,
        assessment_question_choices.question_id,
        assessment_question_choices.id,
      ],
      name: "assessment_attempt_answer_choices_choice_fk",
    }).onDelete("restrict"),
  ],
);

export type AssessmentAttemptAnswerChoice = typeof assessment_attempt_answer_choices.$inferSelect;
export type NewAssessmentAttemptAnswerChoice = typeof assessment_attempt_answer_choices.$inferInsert;
