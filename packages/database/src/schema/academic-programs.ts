import { pgTable, uuid, text, uniqueIndex, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";

export const academic_programs = pgTable(
  "academic_programs",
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
    check("academic_programs_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("academic_programs_institution_name_unique").on(
      table.institution_id,
      table.name,
    ),
    uniqueIndex("academic_programs_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("academic_programs_code_ci_idx").on(
      table.institution_id,
      sql`lower(${table.code})`,
    ).where(sql`${table.code} IS NOT NULL`),

  ],
);

export type AcademicProgram = typeof academic_programs.$inferSelect;
export type NewAcademicProgram = typeof academic_programs.$inferInsert;