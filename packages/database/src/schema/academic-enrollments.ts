import { pgTable, uuid, text, uniqueIndex, index, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { academic_cohorts } from "./academic-cohorts.js";

/**
 * Academic enrollments — membership ↔ cohort binding for a given academic period.
 *
 * Cohort is the normalized structural anchor: year is required on the cohort and
 * program/level are derivable through it, so no redundant structural IDs exist here.
 *
 * Candidate keys:
 * - (institution_id, id): generic tenant-safe child references.
 * - (institution_id, institution_membership_id, id): ownership-consistency FK target
 *   used by offering_enrollments.
 * - (institution_id, institution_membership_id, academic_cohort_id): prevents duplicate
 *   enrollment of one membership in the same cohort.
 */
export const academic_enrollments = pgTable(
  "academic_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    institution_membership_id: uuid("institution_membership_id").notNull(),
    academic_cohort_id: uuid("academic_cohort_id").notNull(),
    status: text("status", { enum: ["active", "completed", "withdrawn"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (table) => [
    check("academic_enrollments_status_check", sql`${table.status} IN ('active', 'completed', 'withdrawn')`),
    uniqueIndex("academic_enrollments_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("academic_enrollments_institution_membership_id_unique").on(
      table.institution_id,
      table.institution_membership_id,
      table.id,
    ),
    uniqueIndex("academic_enrollments_membership_cohort_unique").on(
      table.institution_id,
      table.institution_membership_id,
      table.academic_cohort_id,
    ),
    index("academic_enrollments_institution_cohort_idx").on(
      table.institution_id,
      table.academic_cohort_id,
    ),
    foreignKey({
      columns: [table.institution_id, table.institution_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "academic_enrollments_institution_membership_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.academic_cohort_id],
      foreignColumns: [academic_cohorts.institution_id, academic_cohorts.id],
      name: "academic_enrollments_institution_cohort_fk",
    }).onDelete("restrict"),
  ],
);

export type AcademicEnrollment = typeof academic_enrollments.$inferSelect;
export type NewAcademicEnrollment = typeof academic_enrollments.$inferInsert;
