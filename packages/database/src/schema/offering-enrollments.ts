import { pgTable, uuid, text, uniqueIndex, index, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { academic_enrollments } from "./academic-enrollments.js";
import { subject_offerings } from "./subject-offerings.js";

/**
 * Offering enrollments — membership participation in a specific subject offering.
 *
 * Ownership invariant: the 3-column composite FK proves that
 * institution_membership_id is the SAME membership the referenced academic
 * enrollment belongs to. No independent direct membership FK exists — it would
 * be redundant and would permit same-tenant enrollment/membership mismatch.
 */
export const offering_enrollments = pgTable(
  "offering_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    academic_enrollment_id: uuid("academic_enrollment_id").notNull(),
    institution_membership_id: uuid("institution_membership_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    status: text("status", { enum: ["active", "completed", "withdrawn"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (table) => [
    check("offering_enrollments_status_check", sql`${table.status} IN ('active', 'completed', 'withdrawn')`),
    uniqueIndex("offering_enrollments_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("offering_enrollments_institution_offering_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.id,
    ),
    uniqueIndex("offering_enrollments_membership_offering_unique").on(
      table.institution_id,
      table.institution_membership_id,
      table.subject_offering_id,
    ),
    index("offering_enrollments_institution_enrollment_idx").on(
      table.institution_id,
      table.academic_enrollment_id,
    ),
    index("offering_enrollments_institution_offering_idx").on(
      table.institution_id,
      table.subject_offering_id,
    ),
    foreignKey({
      columns: [table.institution_id, table.institution_membership_id, table.academic_enrollment_id],
      foreignColumns: [academic_enrollments.institution_id, academic_enrollments.institution_membership_id, academic_enrollments.id],
      name: "offering_enrollments_ownership_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "offering_enrollments_institution_offering_fk",
    }).onDelete("restrict"),
  ],
);

export type OfferingEnrollment = typeof offering_enrollments.$inferSelect;
export type NewOfferingEnrollment = typeof offering_enrollments.$inferInsert;
