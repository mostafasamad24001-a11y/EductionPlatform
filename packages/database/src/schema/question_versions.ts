import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { questions } from "./questions.js";

export const question_versions = pgTable(
  "question_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    question_id: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
    version_number: integer("version_number").notNull().default(1),
    question_type: text("question_type", {
      enum: ["single_choice", "multiple_choice", "true_false"],
    }).notNull(),
    text: text("text").notNull(),
    points: numeric("points", { precision: 8, scale: 2 }).notNull(),
    correct_boolean: boolean("correct_boolean"),
    // Migration 0036 defines created_at only — no updated_at on immutable versions.
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("question_versions_version_number_check", sql`${table.version_number} >= 1`),
    check(
      "question_versions_points_check",
      sql`${table.points} >= 0.01 AND ${table.points} <= 1000.00`,
    ),
    uniqueIndex("question_versions_question_version_unique").on(table.question_id, table.version_number),
    index("question_versions_question_id_idx").on(table.question_id),
    index("question_versions_question_version_idx").on(table.question_id, table.version_number),
  ],
);

export type QuestionVersion = typeof question_versions.$inferSelect;
export type NewQuestionVersion = typeof question_versions.$inferInsert;
