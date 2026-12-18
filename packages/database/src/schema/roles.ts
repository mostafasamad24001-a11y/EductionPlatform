import { pgTable, uuid, text, boolean } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";

/**
 * Roles — system role definitions (built-in and institution-level).
 *
 * System roles (is_system = true) are immutable built-in definitions.
 * Application-custom roles may be added later but are not implemented in Normal Edition.
 */
export const roles = pgTable(
  "roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    is_system: boolean("is_system").notNull().default(false),
    created_at: timestamps.created_at.notNull().defaultNow(),
    updated_at: timestamps.updated_at.notNull().defaultNow(),
  },
  (table) => [
    // System roles have immutable keys; application must not rename/delete them.
    {
      roleKeyCheck: sql`CHECK (${table.key} ~ '^[a-z][a-z0-9_-]*$')`,
    },
  ],
);

/**
 * Alias for publicly exported type inference.
 */
export type Role = typeof roles.$inferSelect;

/**
 * Alias for insert-type inference.
 */
export type NewRole = typeof roles.$inferInsert;