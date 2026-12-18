import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { offering_enrollments } from "./offering-enrollments.js";
import { assessments } from "./assessments.js";
import { timestamps } from "./schema.helpers.js";

export const assessment_attempts = pgTable(
  "assessment_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    assessment_id: uuid("assessment_id").notNull(),
    offering_enrollment_id: uuid("offering_enrollment_id").notNull(),
    attempt_number: integer("attempt_number").notNull(),
    status: text("status", { enum: ["in_progress", "submitted"] }).notNull(),
    started_at: timestamp("started_at", { withTimezone: true }).notNull(),
    expires_at: timestamp("expires_at", { withTimezone: true }),
    submitted_at: timestamp("submitted_at", { withTimezone: true }),
    question_order: jsonb("question_order").notNull(),
    score: numeric("score", { precision: 10, scale: 2 }),
    max_score: numeric("max_score", { precision: 10, scale: 2 }),
    ...timestamps,
  },
  (table) => [
    check("assessment_attempts_status_check", sql`${table.status} IN ('in_progress','submitted')`),
    check("assessment_attempts_attempt_number_check", sql`${table.attempt_number} >= 1`),
    check(
      "assessment_attempts_state_check",
      sql`(${table.status} = 'in_progress' AND ${table.submitted_at} IS NULL AND ${table.score} IS NULL AND ${table.max_score} IS NULL) OR (${table.status} = 'submitted' AND ${table.submitted_at} IS NOT NULL AND ${table.score} IS NOT NULL AND ${table.max_score} IS NOT NULL)`,
    ),
    check(
      "assessment_attempts_score_non_negative_check",
      sql`${table.score} IS NULL OR ${table.score} >= 0`,
    ),
    check(
      "assessment_attempts_max_score_positive_check",
      sql`${table.max_score} IS NULL OR ${table.max_score} > 0`,
    ),
    check(
      "assessment_attempts_score_le_max_check",
      sql`${table.score} IS NULL OR ${table.max_score} IS NULL OR ${table.score} <= ${table.max_score}`,
    ),
    check(
      "assessment_attempts_expiry_after_start_check",
      sql`${table.expires_at} IS NULL OR ${table.expires_at} > ${table.started_at}`,
    ),
    uniqueIndex("assessment_attempts_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("assessment_attempts_institution_offering_assessment_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.assessment_id,
      table.id,
    ),
    uniqueIndex("assessment_attempts_assessment_enrollment_attempt_number_unique").on(
      table.institution_id,
      table.assessment_id,
      table.offering_enrollment_id,
      table.attempt_number,
    ),
    uniqueIndex("assessment_attempts_in_progress_unique")
      .on(table.institution_id, table.assessment_id, table.offering_enrollment_id)
      .where(sql`${table.status} = 'in_progress'`),
    uniqueIndex("assessment_attempts_institution_offering_enrollment_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.offering_enrollment_id,
      table.id,
    ),
    index("assessment_attempts_institution_assessment_enrollment_idx").on(
      table.institution_id,
      table.assessment_id,
      table.offering_enrollment_id,
    ),
    index("assessment_attempts_institution_assessment_status_idx").on(
      table.institution_id,
      table.assessment_id,
      table.status,
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "assessment_attempts_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id, table.assessment_id],
      foreignColumns: [
        assessments.institution_id,
        assessments.subject_offering_id,
        assessments.id,
      ],
      name: "assessment_attempts_institution_assessment_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.offering_enrollment_id,
      ],
      foreignColumns: [
        offering_enrollments.institution_id,
        offering_enrollments.subject_offering_id,
        offering_enrollments.id,
      ],
      name: "assessment_attempts_institution_offering_enrollment_fk",
    }).onDelete("restrict"),
  ],
);

export type AssessmentAttempt = typeof assessment_attempts.$inferSelect;
export type NewAssessmentAttempt = typeof assessment_attempts.$inferInsert;
