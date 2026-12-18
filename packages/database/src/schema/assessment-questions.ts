import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { assessments } from "./assessments.js";
import { timestamps } from "./schema.helpers.js";
import { question_versions } from "./question_versions.js";

export const assessment_questions = pgTable(
  "assessment_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    assessment_id: uuid("assessment_id").notNull(),
    question_type: text("question_type", {
      enum: ["single_choice", "multiple_choice", "true_false"],
    }).notNull(),
    text: text("text").notNull(),
    points: numeric("points", { precision: 8, scale: 2 }).notNull(),
    sequence: integer("sequence").notNull(),
    correct_boolean: boolean("correct_boolean"),
    question_version_id: uuid("question_version_id"),
    ...timestamps,
  },
  (table) => [
    check(
      "assessments_questions_text_length_check",
      sql`char_length(btrim(${table.text})) BETWEEN 1 AND 2000`,
    ),
    check(
      "assessment_questions_points_check",
      sql`${table.points} >= 0.01 AND ${table.points} <= 1000.00`,
    ),
    check("assessment_questions_sequence_positive_check", sql`${table.sequence} >= 1`),
    check(
      "assessment_questions_true_false_correct_boolean_check",
      sql`(${table.question_type} = 'true_false' AND ${table.correct_boolean} IS NOT NULL) OR (${table.question_type} IN ('single_choice','multiple_choice') AND ${table.correct_boolean} IS NULL)`,
    ),
    uniqueIndex("assessment_questions_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("assessment_questions_institution_offering_assessment_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.assessment_id,
      table.id,
    ),
    uniqueIndex("assessment_questions_institution_assessment_sequence_unique").on(
      table.institution_id,
      table.assessment_id,
      table.sequence,
    ),
    index("assessment_questions_institution_assessment_idx").on(
      table.institution_id,
      table.assessment_id,
    ),
    index("assessment_questions_question_version_id_idx").on(
      table.question_version_id,
    ),
    // Migration 0036 creates this FK inline; match its actual PostgreSQL name.
    foreignKey({
      columns: [table.question_version_id],
      foreignColumns: [question_versions.id],
      name: "assessment_questions_question_version_id_fkey",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "assessment_questions_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id, table.assessment_id],
      foreignColumns: [
        assessments.institution_id,
        assessments.subject_offering_id,
        assessments.id,
      ],
      name: "assessment_questions_institution_offering_assessment_fk",
    }).onDelete("restrict"),
  ],
);

export type AssessmentQuestion = typeof assessment_questions.$inferSelect;
export type NewAssessmentQuestion = typeof assessment_questions.$inferInsert;
