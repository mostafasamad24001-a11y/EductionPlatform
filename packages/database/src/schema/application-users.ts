import { pgTable, uuid, text, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";

/**
 * Application users — stable application-domain identity.
 *
 * Lifecycle:
 * - invited: identity created but full activation/auth linking may not be complete
 * - active: normal account
 * - suspended: temporarily blocked globally
 * - deactivated: account no longer active but historical data remains
 *
 * auth_user_id links to Supabase auth.users.id when a Supabase identity exists.
 * The column is unique so each Supabase identity maps to at most one app user.
 * Nullable: application users may exist before auth activation, after auth identity
 * deletion, during invitation state, or during account relinking.
 * ON DELETE SET NULL ensures deleting an auth identity does not erase the app user.
 *
 * The FK constraint (application_users_auth_user_id_users_id_fk) is managed via
 * manual migration (0003_add_check_constraints.sql), not Drizzle auto-generation,
 * because auth.users is an external Supabase-owned table.
 *
 * Real PostgreSQL CHECK constraints (enforced at the DB level, not just TS inference):
 * - preferred_language IN ('ar', 'en')
 * - status IN ('invited', 'active', 'suspended', 'deactivated')
 */
export const application_users = pgTable(
  "application_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    auth_user_id: uuid("auth_user_id").unique(),
    email: text("email").notNull(),
    display_name: text("display_name"),
    first_name: text("first_name"),
    last_name: text("last_name"),
    phone: text("phone"),
    avatar_url: text("avatar_url"),
    preferred_language: text("preferred_language").notNull().default("en"),
    status: text("status", { enum: ["invited", "active", "suspended", "deactivated"] })
      .notNull()
      .default("invited"),
    ...timestamps,
  },
  (table) => [
    // Real PostgreSQL CHECK constraint for preferred_language
    {
      preferredLanguageCk: sql`CHECK (${table.preferred_language} IN ('ar', 'en'))`,
    },
    // Real PostgreSQL CHECK constraint for status
    {
      statusCk: sql`CHECK (${table.status} IN ('invited', 'active', 'suspended', 'deactivated'))`,
    },
    // Case-insensitive email uniqueness via lower() expression in index
    // Single authoritative index — removed redundant case-sensitive uidx.
    uniqueIndex("application_users_email_lower_idx").on(
      sql`lower(${table.email})`
    ),
  ],
);

/**
 * Alias for publicly exported type inference.
 */
export type ApplicationUser = typeof application_users.$inferSelect;

/**
 * Alias for insert-type inference.
 */
export type NewApplicationUser = typeof application_users.$inferInsert;