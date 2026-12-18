import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, timestamp, boolean, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { timestamps } from "./schema.helpers.js";

/**
 * Announcements - institution-scoped announcements with publish lifecycle.
 *
 * One row per announcement. Visibility is a coarse audience hint evaluated
 * by the service layer / policy against membership-derived role sets.
 * Author is required (server-asserted) and tenant-scoped via composite index.
 */
export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    author_id: uuid("author_id").notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    visibility: varchar("visibility", { length: 20 }).notNull().default("all"),
    pinned: boolean("pinned").notNull().default(false),
    published_at: timestamp("published_at", { withTimezone: true }),
    created_at: timestamps.created_at,
    updated_at: timestamps.updated_at,
  },
  (table) => [
    index("announcements_institution_status_idx").on(table.institution_id, table.status),
    index("announcements_institution_published_idx").on(table.institution_id, table.published_at),
    uniqueIndex("announcements_institution_id_id_unique").on(table.institution_id, table.id),
    foreignKey({ columns: [table.institution_id], foreignColumns: [institutions.id], name: "announcements_institution_fk" }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.author_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "announcements_institution_author_fk",
    }).onDelete("restrict"),
    check("announcements_status_check", sql`${table.status} IN ('draft', 'published', 'archived')`),
    check("announcements_visibility_check", sql`${table.visibility} IN ('all', 'students', 'teachers', 'parents')`),
  ],
);

export type Announcement = typeof announcements.$inferSelect;
export type NewAnnouncement = typeof announcements.$inferInsert;
