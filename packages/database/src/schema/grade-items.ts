import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  numeric,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { subject_offerings } from "./subject-offerings.js";
import { assessments } from "./assessments.js";
import { timestamps } from "./schema.helpers.js";

/**
 * Grade items — manual or assessment-linked grading items within a subject
 * offering.
 *
 * Lifecycle source of truth: `status` (draft | released | archived). The item
 * is terminal-frozen once `archived` (enforced at the application layer).
 * `source_type` / `source_assessment_id` / `max_points` are immutable after
 * creation (application + source_consistency_check).
 */
export const grade_items = pgTable(
  "grade_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    name: text("name").notNull(),
    source_type: text("source_type", { enum: ["manual", "assessment"] }).notNull(),
    source_assessment_id: uuid("source_assessment_id"),
    max_points: numeric("max_points", { precision: 10, scale: 2 }).notNull(),
    status: text("status", { enum: ["draft", "released", "archived"] })
      .notNull()
      .default("draft"),
    created_by_membership_id: uuid("created_by_membership_id").notNull(),
    updated_by_membership_id: uuid("updated_by_membership_id").notNull(),
    ...timestamps,
  },
  (table) => [
    check("grade_items_status_check", sql`${table.status} IN ('draft','released','archived')`),
    check("grade_items_source_type_check", sql`${table.source_type} IN ('manual','assessment')`),
    check(
      "grade_items_source_consistency_check",
      sql`(${table.source_type} = 'manual' AND ${table.source_assessment_id} IS NULL) OR (${table.source_type} = 'assessment' AND ${table.source_assessment_id} IS NOT NULL)`,
    ),
    check(
      "grade_items_name_length_check",
      sql`char_length(btrim(${table.name})) BETWEEN 1 AND 200`,
    ),
    check(
      "grade_items_max_points_positive_check",
      sql`${table.max_points} >= 0.01 AND ${table.max_points} <= 99999999.99`,
    ),
    uniqueIndex("grade_items_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("grade_items_institution_offering_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.id,
    ),
    uniqueIndex("grade_items_source_assessment_unique")
      .on(table.institution_id, table.source_assessment_id)
      .where(sql`${table.source_assessment_id} IS NOT NULL`),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "grade_items_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "grade_items_institution_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id, table.source_assessment_id],
      foreignColumns: [
        assessments.institution_id,
        assessments.subject_offering_id,
        assessments.id,
      ],
      name: "grade_items_institution_source_assessment_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.created_by_membership_id],
      foreignColumns: [
        institution_memberships.institution_id,
        institution_memberships.id,
      ],
      name: "grade_items_institution_creator_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.updated_by_membership_id],
      foreignColumns: [
        institution_memberships.institution_id,
        institution_memberships.id,
      ],
      name: "grade_items_institution_updater_fk",
    }).onDelete("restrict"),
  ],
);

export type GradeItem = typeof grade_items.$inferSelect;
export type NewGradeItem = typeof grade_items.$inferInsert;