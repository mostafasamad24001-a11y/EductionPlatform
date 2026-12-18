import { pgTable, uuid, text, integer, uniqueIndex, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { academic_programs } from "./academic-programs.js";

export const academic_levels = pgTable(
  "academic_levels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    academic_program_id: uuid("academic_program_id").notNull(),
    sequence: integer("sequence").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    status: text("status", { enum: ["active", "archived"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (table) => [
    check("academic_levels_sequence_check", sql`${table.sequence} > 0`),
    check("academic_levels_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("academic_levels_program_sequence_unique").on(
      table.academic_program_id,
      table.sequence,
    ),
    uniqueIndex("academic_levels_institution_program_name_unique").on(
      table.institution_id,
      table.academic_program_id,
      table.name,
    ),
    uniqueIndex("academic_levels_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("academic_levels_institution_program_id_unique").on(
      table.institution_id,
      table.academic_program_id,
      table.id,
    ),
    foreignKey({
      columns: [table.institution_id, table.academic_program_id],
      foreignColumns: [academic_programs.institution_id, academic_programs.id],
      name: "academic_levels_institution_program_fk",
    }).onDelete("restrict"),
  ],
);

export type AcademicLevel = typeof academic_levels.$inferSelect;
export type NewAcademicLevel = typeof academic_levels.$inferInsert;