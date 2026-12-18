import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { assignments } from "./assignments.js";
import { institutions } from "./institutions.js";

export const assignment_attachments = pgTable("assignment_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  assignment_id: uuid("assignment_id").notNull(),
  file_key: text("file_key").notNull(),
  institution_id: uuid("institution_id").notNull(),
  position: serial("position").notNull().default(0),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("assignment_attachments_assignment_fk", sql`${table.assignment_id} IS NOT NULL`),
  check("assignment_attachments_institution_fk", sql`${table.institution_id} IS NOT NULL`),
  check("assignment_attachments_position_nonneg", sql`${table.position} >= 0`),
  uniqueIndex("assignment_attachments_institution_id_id_unique").on(table.institution_id, table.id),
  foreignKey({
    columns: [table.institution_id, table.assignment_id],
    foreignColumns: [assignments.institution_id, assignments.id],
    name: "assignment_attachments_institution_assignment_fk",
  }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "assignment_attachments_institution_fk" }).onDelete("restrict"),
  index("assignment_attachments_assignment_id_idx").on(table.assignment_id),
  uniqueIndex("assignment_attachments_assignment_position_unique").on(table.assignment_id, table.position),
  uniqueIndex("assignment_attachments_institution_file_key_unique").on(table.institution_id, table.file_key),
]);

export type AssignmentAttachment = typeof assignment_attachments.$inferSelect;
export type NewAssignmentAttachment = typeof assignment_attachments.$inferInsert;