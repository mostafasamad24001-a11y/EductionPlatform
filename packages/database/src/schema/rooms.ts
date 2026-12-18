import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { institutions } from "./institutions.js";
import { timestamps } from "./schema.helpers.js";

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    code: text("code"),
    building: text("building"),
    floor: text("floor"),
    status: text("status", { enum: ["active", "archived"] }).notNull().default("active"),
    ...timestamps,
  },
  (table) => [
    check("rooms_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("rooms_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("rooms_name_ci_unique").on(table.institution_id, sql`lower(${table.name})`),
    uniqueIndex("rooms_code_ci_unique")
      .on(table.institution_id, sql`lower(${table.code})`)
      .where(sql`${table.code} IS NOT NULL`),
    index("rooms_list_idx").on(table.institution_id, table.name, table.id),
  ],
);

export type Room = typeof rooms.$inferSelect;
export type NewRoom = typeof rooms.$inferInsert;
