import { pgTable, uuid, text, uniqueIndex, timestamp } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { application_users } from "./application-users.js";
import { timestamps } from "./schema.helpers.js";

/**
 * Platform administrators — platform-level privileged users.
 *
 * This table is structurally separate from institution memberships and roles.
 * A platform administrator does NOT automatically inherit institution roles.
 * Cross-institution platform operations must use explicit privileged services.
 *
 * Status lifecycle with real PostgreSQL CHECK constraint:
 * - active: platform admin privileges are currently granted
 * - revoked: privileges have been revoked
 */
export const platform_administrators = pgTable(
  "platform_administrators",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => application_users.id, { onDelete: "restrict" }),
    status: text("status", { enum: ["active", "revoked"] })
      .notNull()
      .default("active"),
    granted_at: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    revoked_at: timestamp("revoked_at", { withTimezone: true }),
    created_at: timestamps.created_at.notNull().defaultNow(),
    updated_at: timestamps.updated_at.notNull().defaultNow(),
  },
  (table) => [
    // Real PostgreSQL CHECK constraint for status
    {
      platformAdministratorsStatusCk: sql`CHECK (${table.status} IN ('active', 'revoked'))`,
    },
    // Prevent duplicate active platform admin entries per user
    uniqueIndex("platform_administrators_user_id_active_idx").on(table.user_id),
  ],
);

/**
 * Aliases for type inference.
 */
export type PlatformAdministrator = typeof platform_administrators.$inferSelect;
export type NewPlatformAdministrator = typeof platform_administrators.$inferInsert;