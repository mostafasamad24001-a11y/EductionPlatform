import { pgTable, uuid, text, uniqueIndex, timestamp } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { application_users } from "./application-users.js";
import { institutions } from "./institutions.js";

/**
 * Institution memberships — user ↔ institution binding.
 *
 * One membership per user per institution (unique constraint enforced).
 * Roles are assigned via the dedicated many-to-many table `membership_roles`,
 * not as a single role_key column on this table.
 *
 * Status lifecycle with real PostgreSQL CHECK constraint:
 * - invited: membership provisioned but not fully active
 * - active: can participate if global account status also permits
 * - suspended: temporarily denied institution access
 * - archived: historical membership
 */
export const institution_memberships = pgTable(
  "institution_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => application_users.id, { onDelete: "restrict" }),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    status: text("status", {
      enum: ["invited", "active", "suspended", "archived"],
    })
      .notNull()
      .default("invited"),
    joined_at: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    left_at: timestamp("left_at", { withTimezone: true }),
    created_at: timestamps.created_at.notNull().defaultNow(),
    updated_at: timestamps.updated_at.notNull().defaultNow(),
  },
  (table) => [
    // Real PostgreSQL CHECK constraint for status
    {
      institutionMembershipsStatusCk: sql`CHECK (${table.status} IN ('invited', 'active', 'suspended', 'archived'))`,
    },
    // One membership per user per institution — unique composite index
    uniqueIndex("institution_memberships_user_institution_unique").on(
      table.user_id,
      table.institution_id
    ),
    // Tenant-safe candidate key — target for composite participation FKs
    uniqueIndex("institution_memberships_institution_id_unique").on(
      table.institution_id,
      table.id
    ),
  ],
);

/**
 * Alias for publicly exported type inference.
 */
export type InstitutionMembership = typeof institution_memberships.$inferSelect;

/**
 * Alias for insert-type inference.
 */
export type NewInstitutionMembership = typeof institution_memberships.$inferInsert;