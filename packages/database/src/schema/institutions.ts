import { pgTable, uuid, text, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";

/**
 * Institutions table — the tenant root entity.
 *
 * Every business entity in the platform ultimately belongs to an institution.
 * This table represents the top-level organizational unit (school, academy,
 * institute, college).
 *
 * Lifecycle statuses with real PostgreSQL CHECK constraint:
 * - active: normal operation, full access
 * - suspended: temporarily disabled, no new operations allowed
 * - archived: permanently closed, historical data preserved
 */
export const institutions = pgTable(
  "institutions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    status: text("status", { enum: ["active", "suspended", "archived"] })
      .notNull()
      .default("active"),
    default_language: text("default_language", { enum: ["en", "ar"] })
      .notNull()
      .default("en"),
    timezone: text("timezone").notNull().default("UTC"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("institutions_slug_idx").on(table.slug),
    // Ensure slug is lowercase alphanumeric with hyphens: [a-z0-9]+(-[a-z0-9]+)*
    {
      slugFormatCheck: sql`CHECK (${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$')`,
    },
    // Real PostgreSQL CHECK constraint for status
    {
      institutionsStatusCk: sql`CHECK (${table.status} IN ('active', 'suspended', 'archived'))`,
    },
  ],
);

/**
 * Alias for publicly exported type inference.
 */
export type Institution = typeof institutions.$inferSelect;

/**
 * Alias for insert-type inference.
 */
export type NewInstitution = typeof institutions.$inferInsert;