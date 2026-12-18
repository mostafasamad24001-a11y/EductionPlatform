import { pgTable, uuid, text, uniqueIndex, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";

export const subjects = pgTable(
  "subjects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    code: text("code"),
    name: text("name").notNull(),
    description: text("description"),
    status: text("status", { enum: ["active", "archived"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (table) => [
    check("subjects_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("subjects_institution_name_unique").on(
      table.institution_id,
      table.name,
    ),
    uniqueIndex("subjects_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("subjects_code_ci_idx").on(
      table.institution_id,
      sql`lower(${table.code})`,
    ).where(sql`${table.code} IS NOT NULL`),

  ],
);

export type Subject = typeof subjects.$inferSelect;
export type NewSubject = typeof subjects.$inferInsert;