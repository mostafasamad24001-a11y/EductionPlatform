import { timestamp } from "drizzle-orm/pg-core";

/**
 * Reusable timestamp columns shared across all tables.
 *
 * - created_at: set on insert, never changes.
 * - updated_at: set on insert, updated on every modification.
 *
 * Both use `timestamptz` (timestamp with time zone) to ensure UTC-safe storage
 * regardless of the server's local timezone setting.
 *
 * The updated_at value is managed by a PostgreSQL trigger (`set_updated_at`)
 * defined in migrations. This ensures correctness even when writes bypass
 * the application layer (e.g., direct SQL, admin tools).
 */
export const timestamps = {
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};
