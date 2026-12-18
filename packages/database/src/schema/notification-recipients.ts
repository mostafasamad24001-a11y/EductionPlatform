import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { notifications } from "./notifications.js";
import { institution_memberships } from "./institution-memberships.js";

/**
 * Notification recipients — per-membership delivery state.
 *
 * Exactly one row per notification per recipient.
 * `read_at` is NULL when unread, set to the read timestamp when read.
 * The `id` column is INTERNAL ONLY — never exposed to HTTP.
 * Client-facing notification ID is always `notifications.id`.
 */
export const notification_recipients = pgTable("notification_recipients", {
  id: uuid("id").primaryKey().defaultRandom(),
  institution_id: uuid("institution_id").notNull(),
  notification_id: uuid("notification_id").notNull(),
  membership_id: uuid("membership_id").notNull(),
  read_at: timestamp("read_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("notification_recipients_read_at_check", sql`${table.read_at} IS NULL OR ${table.read_at} >= ${table.created_at}`),
  uniqueIndex("notification_recipients_notification_membership_unique").on(table.notification_id, table.membership_id),
  index("notification_recipients_membership_notification_idx").on(table.institution_id, table.membership_id, table.created_at.desc(), table.id.desc()),
  index("notification_recipients_membership_unread_count_idx").on(table.institution_id, table.membership_id).where(sql`${table.read_at} IS NULL`),
  uniqueIndex("notification_recipients_institution_id_id_unique").on(table.institution_id, table.id),
  foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "notification_recipients_institution_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.notification_id], foreignColumns: [notifications.institution_id, notifications.id], name: "notification_recipients_notification_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.institution_id, table.membership_id], foreignColumns: [institution_memberships.institution_id, institution_memberships.id], name: "notification_recipients_membership_fk" }).onDelete("restrict"),
]);

export type NotificationRecipient = typeof notification_recipients.$inferSelect;
export type NewNotificationRecipient = typeof notification_recipients.$inferInsert;
