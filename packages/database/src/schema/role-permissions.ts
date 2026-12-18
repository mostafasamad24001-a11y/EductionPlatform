import { pgTable, uuid, primaryKey } from "drizzle-orm/pg-core";
import { roles } from "./roles.js";
import { permissions } from "./permissions.js";

/**
 * Role permissions — many-to-many mapping between roles and permissions.
 *
 * Each row maps a role to a permission it grants.
 * Composite primary key prevents duplicate mappings.
 */
export const role_permissions = pgTable(
  "role_permissions",
  {
    role_id: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permission_id: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (table) => [
    // Prevent duplicate role-permission mappings
    {
      role_permission_mp_key: primaryKey({
        columns: [table.role_id, table.permission_id],
      }),
    },
  ],
);

/**
 * Aliases for type inference.
 */
export type RolePermission = typeof role_permissions.$inferSelect;
export type NewRolePermission = typeof role_permissions.$inferInsert;