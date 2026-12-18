import { sql } from "drizzle-orm";
import { check, foreignKey, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";

/**
 * Notifications — system-generated in-app notification events.
 *
 * One row per notification event, shared across all recipients.
 * Body and title are snapshotted at creation time (immutable).
 * Deduplication enforced via unique constraint on
 * (institution_id, source_entity_type, source_entity_id, event_type).
 */
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  institution_id: uuid("institution_id").notNull(),
  event_type: varchar("event_type", { length: 100 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  body: text("body").notNull(),
  target_path: varchar("target_path", { length: 255 }).notNull(),
  actor_membership_id: uuid("actor_membership_id"),
  source_entity_type: varchar("source_entity_type", { length: 50 }).notNull(),
  source_entity_id: uuid("source_entity_id").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("notifications_event_type_length_check", sql`char_length(${table.event_type}) >= 1 AND char_length(${table.event_type}) <= 100`),
  check("notifications_title_length_check", sql`char_length(${table.title}) >= 1 AND char_length(${table.title}) <= 255`),
  check("notifications_body_length_check", sql`char_length(${table.body}) >= 1 AND char_length(${table.body}) <= 1000`),
  check("notifications_target_path_length_check", sql`char_length(${table.target_path}) >= 1 AND char_length(${table.target_path}) <= 255`),
  check("notifications_source_entity_type_length_check", sql`char_length(${table.source_entity_type}) >= 1 AND char_length(${table.source_entity_type}) <= 50`),
  uniqueIndex("notifications_institution_id_unique").on(table.institution_id, table.id),
  uniqueIndex("notifications_institution_source_unique").on(table.institution_id, table.source_entity_type, table.source_entity_id, table.event_type),
  foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "notifications_institution_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.actor_membership_id], foreignColumns: [institution_memberships.institution_id, institution_memberships.id], name: "notifications_actor_fk" }).onDelete("restrict"),
]);

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
