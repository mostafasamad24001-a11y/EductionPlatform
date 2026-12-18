import { pgTable, uuid, primaryKey } from "drizzle-orm/pg-core";
import { institution_memberships } from "./institution-memberships.js";
import { roles } from "./roles.js";

/**
 * Membership roles — many-to-many assignment of roles to institution memberships.
 *
 * A single membership may have one or more roles.
 * This avoids adding a permanent role_key column to institution_memberships,
 * which would limit a membership to exactly one role.
 *
 * Composite primary key prevents duplicate role assignments per membership.
 */
export const membership_roles = pgTable(
  "membership_roles",
  {
    membership_id: uuid("membership_id")
      .notNull()
      .references(() => institution_memberships.id, { onDelete: "cascade" }),
    role_id: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
  },
  (table) => [
    // Prevent duplicate role assignments per membership
    {
      membership_role_mp_key: primaryKey({
        columns: [table.membership_id, table.role_id],
      }),
    },
  ],
);

/**
 * Aliases for type inference.
 */
export type MembershipRole = typeof membership_roles.$inferSelect;
export type NewMembershipRole = typeof membership_roles.$inferInsert;