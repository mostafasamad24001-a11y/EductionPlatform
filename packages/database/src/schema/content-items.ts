import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { subject_offerings } from "./subject-offerings.js";
import { institution_memberships } from "./institution-memberships.js";
import { timestamps } from "./schema.helpers.js";

export const content_items = pgTable("content_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  institution_id: uuid("institution_id").notNull(),
  subject_offering_id: uuid("subject_offering_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  content_type: text("content_type", { enum: ["file", "url"] }).notNull(),
  external_url: text("external_url"),
  status: text("status", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),
  created_by_membership_id: uuid("created_by_membership_id").notNull(),
  updated_by_membership_id: uuid("updated_by_membership_id").notNull(),
  ...timestamps,
}, (table) => [
  check("content_items_type_check", sql`${table.content_type} IN ('file','url')`),
  check("content_items_status_check", sql`${table.status} IN ('draft','published','archived')`),
  check("content_items_type_url_check", sql`(${table.content_type} = 'url' AND ${table.external_url} IS NOT NULL) OR (${table.content_type} = 'file' AND ${table.external_url} IS NULL)`),
  check("content_items_title_length_check", sql`char_length(btrim(${table.title})) BETWEEN 1 AND 200`),
  check("content_items_url_length_check", sql`${table.external_url} IS NULL OR char_length(${table.external_url}) <= 2048`),
  uniqueIndex("content_items_institution_offering_id_unique").on(table.institution_id, table.subject_offering_id, table.id),
  index("content_items_institution_offering_status_idx").on(table.institution_id, table.subject_offering_id, table.status),
  index("content_items_institution_offering_created_id_idx").on(table.institution_id, table.subject_offering_id, table.created_at.desc(), table.id.desc()),
  uniqueIndex("content_items_institution_id_id_unique").on(table.institution_id, table.id),
  foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "content_items_institution_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.subject_offering_id], foreignColumns: [subject_offerings.institution_id, subject_offerings.id], name: "content_items_institution_offering_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.created_by_membership_id], foreignColumns: [institution_memberships.institution_id, institution_memberships.id], name: "content_items_institution_creator_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.updated_by_membership_id], foreignColumns: [institution_memberships.institution_id, institution_memberships.id], name: "content_items_institution_updater_fk" }).onDelete("restrict"),
]);

export type ContentItem = typeof content_items.$inferSelect;
export type NewContentItem = typeof content_items.$inferInsert;
