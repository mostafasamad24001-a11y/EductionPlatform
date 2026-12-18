import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { timestamps } from "./schema.helpers.js";

export const session_types = pgTable(
  "session_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    code: text("code"),
    status: text("status", { enum: ["active", "archived"] }).notNull().default("active"),
    ...timestamps,
  },
  (table) => [
    check("session_types_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("session_types_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("session_types_name_ci_unique").on(table.institution_id, sql`lower(${table.name})`),
    uniqueIndex("session_types_code_ci_unique")
      .on(table.institution_id, sql`lower(${table.code})`)
      .where(sql`${table.code} IS NOT NULL`),
    index("session_types_list_idx").on(table.institution_id, table.name, table.id),
  ],
);

export type SessionType = typeof session_types.$inferSelect;
export type NewSessionType = typeof session_types.$inferInsert;
