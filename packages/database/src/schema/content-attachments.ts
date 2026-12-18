import { sql } from "drizzle-orm";
import { check, foreignKey, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { content_items } from "./content-items.js";
import { institutions } from "./institutions.js";
import { timestamps } from "./schema.helpers.js";

export const content_attachments = pgTable("content_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  institution_id: uuid("institution_id").notNull(),
  subject_offering_id: uuid("subject_offering_id").notNull(),
  content_item_id: uuid("content_item_id").notNull(),
  object_key: text("object_key").notNull(),
  original_filename: text("original_filename").notNull(),
  mime_type: text("mime_type").notNull(),
  byte_size: integer("byte_size").notNull(),
  content_sha256: text("content_sha256"),
  storage_state: text("storage_state", { enum: ["pending_upload", "ready", "cleanup_pending"] }).notNull().default("pending_upload"),
  upload_expires_at: timestamp("upload_expires_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  check("content_attachments_state_check", sql`${table.storage_state} IN ('pending_upload','ready','cleanup_pending')`),
  check("content_attachments_byte_size_check", sql`${table.byte_size} > 0 AND ${table.byte_size} <= 52428800`),
  check("content_attachments_sha256_check", sql`${table.content_sha256} IS NULL OR ${table.content_sha256} ~ '^[a-f0-9]{64}$'`),
  check("content_attachments_filename_length_check", sql`char_length(btrim(${table.original_filename})) BETWEEN 1 AND 255`),
  check("content_attachments_object_key_length_check", sql`char_length(${table.object_key}) BETWEEN 1 AND 1024`),
  uniqueIndex("content_attachments_institution_item_unique").on(table.institution_id, table.content_item_id),
  uniqueIndex("content_attachments_object_key_unique").on(table.object_key),
  uniqueIndex("content_attachments_institution_id_id_unique").on(table.institution_id, table.id),
  foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "content_attachments_institution_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.subject_offering_id, table.content_item_id], foreignColumns: [content_items.institution_id, content_items.subject_offering_id, content_items.id], name: "content_attachments_institution_item_fk" }).onDelete("restrict"),
]);

export type ContentAttachment = typeof content_attachments.$inferSelect;
export type NewContentAttachment = typeof content_attachments.$inferInsert;
