import { pgTable, uuid, text } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";

/**
 * Permissions — capability definitions for the RBAC system.
 *
 * Permission keys use the pattern <resource>.<action>, e.g. users.read, grades.manage.
 * They represent broad capabilities; resource-level restrictions (e.g. teacher
 * can only grade their own class) are enforced by policy functions, not by
 * permission key granularity alone.
 */
export const permissions = pgTable(
  "permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    resource: text("resource").notNull(),
    action: text("action").notNull(),
    description: text("description"),
    created_at: timestamps.created_at.notNull().defaultNow(),
    updated_at: timestamps.updated_at.notNull().defaultNow(),
  },
  (table) => [
    // Ensure key format is lowercase resource.action
    {
      permissionKeyCheck: sql`CHECK (${table.key} ~ '^[a-z][a-z0-9_.-]*\\.[a-z][a-z0-9_.-]*$')`,
    },
  ],
);

/**
 * Alias for publicly exported type inference.
 */
export type Permission = typeof permissions.$inferSelect;

/**
 * Alias for insert-type inference.
 */
export type NewPermission = typeof permissions.$inferInsert;