import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { subject_offerings } from "./subject-offerings.js";
import { timestamps } from "./schema.helpers.js";

export const assignments = pgTable("assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  institution_id: uuid("institution_id").notNull(),
  subject_offering_id: uuid("subject_offering_id").notNull(),
  title: text("title").notNull(),
  instructions: text("instructions"),
  status: text("status", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),
  opens_at: timestamp("opens_at", { withTimezone: true }),
  due_at: timestamp("due_at", { withTimezone: true }),
  closes_at: timestamp("closes_at", { withTimezone: true }),
  created_by_membership_id: uuid("created_by_membership_id").notNull(),
  updated_by_membership_id: uuid("updated_by_membership_id").notNull(),
  ...timestamps,
}, (table) => [
  check("assignments_status_check", sql`${table.status} IN ('draft','published','archived')`),
  check("assignments_title_length_check", sql`char_length(btrim(${table.title})) BETWEEN 1 AND 200`),
  check("assignments_instructions_length_check", sql`${table.instructions} IS NULL OR char_length(${table.instructions}) <= 20000`),
  check("assignments_open_due_check", sql`${table.opens_at} IS NULL OR ${table.due_at} IS NULL OR ${table.opens_at} <= ${table.due_at}`),
  check("assignments_due_close_check", sql`${table.due_at} IS NULL OR ${table.closes_at} IS NULL OR ${table.due_at} <= ${table.closes_at}`),
  check("assignments_open_close_check", sql`${table.opens_at} IS NULL OR ${table.closes_at} IS NULL OR ${table.opens_at} < ${table.closes_at}`),
  uniqueIndex("assignments_institution_id_unique").on(table.institution_id, table.id),
  uniqueIndex("assignments_institution_offering_id_unique").on(table.institution_id, table.subject_offering_id, table.id),
  index("assignments_manage_list_idx").on(table.institution_id, table.created_at.desc(), table.id.desc()),
  index("assignments_student_list_idx").on(
    table.institution_id, table.subject_offering_id, table.due_at.asc(), table.created_at.desc(), table.id.desc(),
  ).where(sql`${table.status} IN ('published','archived')`),
  foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "assignments_institution_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.subject_offering_id], foreignColumns: [subject_offerings.institution_id, subject_offerings.id], name: "assignments_institution_offering_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.created_by_membership_id], foreignColumns: [institution_memberships.institution_id, institution_memberships.id], name: "assignments_institution_creator_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.updated_by_membership_id], foreignColumns: [institution_memberships.institution_id, institution_memberships.id], name: "assignments_institution_updater_fk" }).onDelete("restrict"),
]);

export type Assignment = typeof assignments.$inferSelect;
export type NewAssignment = typeof assignments.$inferInsert;
