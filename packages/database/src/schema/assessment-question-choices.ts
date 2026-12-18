import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { assessment_questions } from "./assessment-questions.js";
import { timestamps } from "./schema.helpers.js";

export const assessment_question_choices = pgTable(
  "assessment_question_choices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    assessment_id: uuid("assessment_id").notNull(),
    question_id: uuid("question_id").notNull(),
    text: text("text").notNull(),
    sequence: integer("sequence").notNull(),
    is_correct: boolean("is_correct").notNull().default(false),
    ...timestamps,
  },
  (table) => [
    check(
      "assessment_question_choices_text_length_check",
      sql`char_length(btrim(${table.text})) BETWEEN 1 AND 500`,
    ),
    check(
      "assessment_question_choices_sequence_positive_check",
      sql`${table.sequence} >= 1`,
    ),
    uniqueIndex("assessment_question_choices_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex(
      "assessment_question_choices_institution_offering_assessment_question_id_unique",
    ).on(
      table.institution_id,
      table.subject_offering_id,
      table.assessment_id,
      table.question_id,
      table.id,
    ),
    uniqueIndex("assessment_question_choices_institution_question_sequence_unique").on(
      table.institution_id,
      table.question_id,
      table.sequence,
    ),
    index("assessment_question_choices_correct_idx")
      .on(table.institution_id, table.question_id)
      .where(sql`${table.is_correct} = true`),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "assessment_question_choices_institution_fk",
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
      name: "assessment_question_choices_institution_question_fk",
    }).onDelete("restrict"),
  ],
);

export type AssessmentQuestionChoice = typeof assessment_question_choices.$inferSelect;
export type NewAssessmentQuestionChoice = typeof assessment_question_choices.$inferInsert;
