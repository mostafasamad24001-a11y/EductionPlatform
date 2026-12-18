import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { subject_offerings } from "./subject-offerings.js";
import { grade_entries } from "./grade-entries.js";
import { assessment_attempts } from "./assessment-attempts.js";

/**
 * Append-only audit trail for grade-entry changes. Every material change to a
 * grade entry produces exactly one row; records are never updated or deleted.
 */
export const grade_entry_history = pgTable(
  "grade_entry_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    grade_item_id: uuid("grade_item_id").notNull(),
    offering_enrollment_id: uuid("offering_enrollment_id").notNull(),
    grade_entry_id: uuid("grade_entry_id").notNull(),
    action: text("action", { enum: ["created", "updated", "cleared"] }).notNull(),
    change_origin: text("change_origin", { enum: ["manual", "assessment_sync"] }).notNull(),
    points_before: numeric("points_before", { precision: 10, scale: 2 }),
    points_after: numeric("points_after", { precision: 10, scale: 2 }),
    source_attempt_id_before: uuid("source_attempt_id_before"),
    source_attempt_id_after: uuid("source_attempt_id_after"),
    actor_membership_id: uuid("actor_membership_id").notNull(),
    occurred_at: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "grade_entry_history_action_check",
      sql`${table.action} IN ('created','updated','cleared')`,
    ),
    check(
      "grade_entry_history_origin_check",
      sql`${table.change_origin} IN ('manual','assessment_sync')`,
    ),
    check(
      "grade_entry_history_points_before_non_negative_check",
      sql`${table.points_before} IS NULL OR (${table.points_before} >= 0.00 AND ${table.points_before} <= 99999999.99)`,
    ),
    check(
      "grade_entry_history_points_after_non_negative_check",
      sql`${table.points_after} IS NULL OR (${table.points_after} >= 0.00 AND ${table.points_after} <= 99999999.99)`,
    ),
    check(
      "grade_entry_history_source_before_requires_points_check",
      sql`${table.source_attempt_id_before} IS NULL OR ${table.points_before} IS NOT NULL`,
    ),
    check(
      "grade_entry_history_source_after_requires_points_check",
      sql`${table.source_attempt_id_after} IS NULL OR ${table.points_after} IS NOT NULL`,
    ),
    check(
      "grade_entry_history_cleared_state_check",
      sql`${table.action} <> 'cleared' OR (${table.points_after} IS NULL AND ${table.source_attempt_id_after} IS NULL)`,
    ),
    uniqueIndex("grade_entry_history_institution_id_unique").on(table.institution_id, table.id),
    index("grade_entry_history_grade_item_occurred_idx").on(
      table.institution_id,
      table.grade_item_id,
      table.occurred_at.desc(),
      table.id.desc(),
    ),
    index("grade_entry_history_grade_entry_occurred_idx").on(
      table.institution_id,
      table.grade_entry_id,
      table.occurred_at.desc(),
      table.id.desc(),
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "grade_entry_history_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "grade_entry_history_institution_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.grade_item_id,
        table.offering_enrollment_id,
        table.grade_entry_id,
      ],
      foreignColumns: [
        grade_entries.institution_id,
        grade_entries.subject_offering_id,
        grade_entries.grade_item_id,
        grade_entries.offering_enrollment_id,
        grade_entries.id,
      ],
      name: "grade_entry_history_grade_entry_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.offering_enrollment_id,
        table.source_attempt_id_before,
      ],
      foreignColumns: [
        assessment_attempts.institution_id,
        assessment_attempts.subject_offering_id,
        assessment_attempts.offering_enrollment_id,
        assessment_attempts.id,
      ],
      name: "grade_entry_history_source_attempt_before_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.offering_enrollment_id,
        table.source_attempt_id_after,
      ],
      foreignColumns: [
        assessment_attempts.institution_id,
        assessment_attempts.subject_offering_id,
        assessment_attempts.offering_enrollment_id,
        assessment_attempts.id,
      ],
      name: "grade_entry_history_source_attempt_after_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.actor_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "grade_entry_history_actor_fk",
    }).onDelete("restrict"),
  ],
);

export type GradeEntryHistory = typeof grade_entry_history.$inferSelect;
export type NewGradeEntryHistory = typeof grade_entry_history.$inferInsert;