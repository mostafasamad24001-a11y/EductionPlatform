import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { assignments } from "./assignments.js";
import { institutions } from "./institutions.js";
import { offering_enrollments } from "./offering-enrollments.js";
import { timestamps } from "./schema.helpers.js";

export const assignment_submissions = pgTable("assignment_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  institution_id: uuid("institution_id").notNull(),
  subject_offering_id: uuid("subject_offering_id").notNull(),
  assignment_id: uuid("assignment_id").notNull(),
  offering_enrollment_id: uuid("offering_enrollment_id").notNull(),
  text_content: text("text_content").notNull(),
  submitted_at: timestamp("submitted_at", { withTimezone: true }).notNull(),
  ...timestamps,
}, (table) => [
  check("assignment_submissions_text_length_check", sql`char_length(btrim(${table.text_content})) BETWEEN 1 AND 20000`),
  uniqueIndex("assignment_submissions_institution_id_unique").on(table.institution_id, table.id),
  uniqueIndex("assignment_submissions_assignment_enrollment_unique").on(table.institution_id, table.assignment_id, table.offering_enrollment_id),
  index("assignment_submissions_enrollment_assignment_idx").on(table.institution_id, table.offering_enrollment_id, table.assignment_id),
  foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "assignment_submissions_institution_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.subject_offering_id, table.assignment_id], foreignColumns: [assignments.institution_id, assignments.subject_offering_id, assignments.id], name: "assignment_submissions_institution_assignment_offering_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.subject_offering_id, table.offering_enrollment_id], foreignColumns: [offering_enrollments.institution_id, offering_enrollments.subject_offering_id, offering_enrollments.id], name: "assignment_submissions_institution_enrollment_offering_fk" }).onDelete("restrict"),
]);

export type AssignmentSubmission = typeof assignment_submissions.$inferSelect;
export type NewAssignmentSubmission = typeof assignment_submissions.$inferInsert;
