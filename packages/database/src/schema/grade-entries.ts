import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { subject_offerings } from "./subject-offerings.js";
import { grade_items } from "./grade-items.js";
import { offering_enrollments } from "./offering-enrollments.js";
import { assessment_attempts } from "./assessment-attempts.js";
import { timestamps } from "./schema.helpers.js";

/**
 * Grade entries — one per (institution, subject_offering, grade_item,
 * offering_enrollment) combination.
 *
 * `points` NULL means "ungraded" (student-visible as an empty cell, historical
 * row might still exist). `source_attempt_id` is only set for
 * assessment-synced entries. On manual override, source_attempt_id is cleared
 * (set to null). On a subsequent sync, the winning attempt's id is restored.
 * Points are never null when source_attempt_id is non-null (CHECK enforced).
 */
export const grade_entries = pgTable(
  "grade_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    grade_item_id: uuid("grade_item_id").notNull(),
    offering_enrollment_id: uuid("offering_enrollment_id").notNull(),
    /**
     * NULL = ungraded. Non-null = 0.00 .. 99,999,999.99 (numeric(10,2)).
     * Never exceeds the owning grade item's max_points (app-layer invariant).
     */
    points: numeric("points", { precision: 10, scale: 2 }),
    feedback: text("feedback"),
    /**
     * Only for assessment-linked items; points is derived from the attempt.
     * NULL for manual items and cleared entries. Cleared on manual override,
     * restored on sync.
     */
    source_attempt_id: uuid("source_attempt_id"),
    created_by_membership_id: uuid("created_by_membership_id").notNull(),
    updated_by_membership_id: uuid("updated_by_membership_id").notNull(),
    ...timestamps,
  },
  (table) => [
    check(
      "grade_entries_points_non_negative_check",
      sql`${table.points} IS NULL OR (${table.points} >= 0.00 AND ${table.points} <= 99999999.99)`,
    ),
    check(
      "grade_entries_source_attempt_requires_points_check",
      sql`${table.source_attempt_id} IS NULL OR ${table.points} IS NOT NULL`,
    ),
    uniqueIndex("grade_entries_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("grade_entries_item_enrollment_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.grade_item_id,
      table.offering_enrollment_id,
    ),
    uniqueIndex("grade_entries_scope_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.grade_item_id,
      table.offering_enrollment_id,
      table.id,
    ),
    index("grade_entries_institution_enrollment_idx").on(
      table.institution_id,
      table.subject_offering_id,
      table.offering_enrollment_id,
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "grade_entries_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "grade_entries_institution_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id, table.grade_item_id],
      foreignColumns: [
        grade_items.institution_id,
        grade_items.subject_offering_id,
        grade_items.id,
      ],
      name: "grade_entries_institution_item_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id, table.offering_enrollment_id],
      foreignColumns: [
        offering_enrollments.institution_id,
        offering_enrollments.subject_offering_id,
        offering_enrollments.id,
      ],
      name: "grade_entries_institution_enrollment_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [
        table.institution_id,
        table.subject_offering_id,
        table.offering_enrollment_id,
        table.source_attempt_id,
      ],
      foreignColumns: [
        assessment_attempts.institution_id,
        assessment_attempts.subject_offering_id,
        assessment_attempts.offering_enrollment_id,
        assessment_attempts.id,
      ],
      name: "grade_entries_source_attempt_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.created_by_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "grade_entries_institution_creator_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.updated_by_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "grade_entries_institution_updater_fk",
    }).onDelete("restrict"),
  ],
);

export type GradeEntry = typeof grade_entries.$inferSelect;
export type NewGradeEntry = typeof grade_entries.$inferInsert;