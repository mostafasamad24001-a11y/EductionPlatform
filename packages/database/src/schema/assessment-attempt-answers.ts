import {
  boolean,
  foreignKey,
  index,
  pgTable,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { assessment_questions } from "./assessment-questions.js";
import { assessment_attempts } from "./assessment-attempts.js";
import { timestamps } from "./schema.helpers.js";

export const assessment_attempt_answers = pgTable(
  "assessment_attempt_answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    assessment_id: uuid("assessment_id").notNull(),
    attempt_id: uuid("attempt_id").notNull(),
    question_id: uuid("question_id").notNull(),
    boolean_answer: boolean("boolean_answer"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("assessment_attempt_answers_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex(
      "assessment_attempt_answers_institution_offering_assessment_question_id_unique",
    ).on(
      table.institution_id,
      table.subject_offering_id,
      table.assessment_id,
      table.question_id,
      table.id,
    ),
    uniqueIndex("assessment_attempt_answers_attempt_question_unique").on(
      table.institution_id,
      table.attempt_id,
      table.question_id,
    ),
    index("assessment_attempt_answers_attempt_idx").on(
      table.institution_id,
      table.attempt_id,
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "assessment_attempt_answers_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.assessment_id,
        table.attempt_id,
      ],
      foreignColumns: [
        assessment_attempts.institution_id,
        assessment_attempts.subject_offering_id,
        assessment_attempts.assessment_id,
        assessment_attempts.id,
      ],
      name: "assessment_attempt_answers_attempt_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.assessment_id,
        table.question_id,
      ],
      foreignColumns: [
        assessment_questions.institution_id,
        assessment_questions.subject_offering_id,
        assessment_questions.assessment_id,
        assessment_questions.id,
      ],
      name: "assessment_attempt_answers_question_fk",
    }).onDelete("restrict"),
  ],
);

export type AssessmentAttemptAnswer = typeof assessment_attempt_answers.$inferSelect;
export type NewAssessmentAttemptAnswer = typeof assessment_attempt_answers.$inferInsert;
