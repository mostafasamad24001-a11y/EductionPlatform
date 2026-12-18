import { pgTable, uuid, uniqueIndex, index, foreignKey } from "drizzle-orm/pg-core";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { subject_offerings } from "./subject-offerings.js";

/**
 * Teaching assignments — teacher membership assigned to a subject offering.
 *
 * Role-agnostic by design: no FK or check proves the membership has a "teacher"
 * role; role suitability belongs to application authorization. One offering may
 * have multiple teachers; one membership cannot be assigned twice to the same
 * offering.
 */
export const teaching_assignments = pgTable(
  "teaching_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    institution_membership_id: uuid("institution_membership_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("teaching_assignments_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("teaching_assignments_membership_offering_unique").on(
      table.institution_id,
      table.institution_membership_id,
      table.subject_offering_id,
    ),
    index("teaching_assignments_institution_offering_idx").on(
      table.institution_id,
      table.subject_offering_id,
    ),
    foreignKey({
      columns: [table.institution_id, table.institution_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "teaching_assignments_institution_membership_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "teaching_assignments_institution_offering_fk",
    }).onDelete("restrict"),
  ],
);

export type TeachingAssignment = typeof teaching_assignments.$inferSelect;
export type NewTeachingAssignment = typeof teaching_assignments.$inferInsert;
