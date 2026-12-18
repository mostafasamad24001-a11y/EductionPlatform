import { pgTable, uuid, text, integer, uniqueIndex, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { academic_years } from "./academic-years.js";
import { academic_programs } from "./academic-programs.js";
import { academic_levels } from "./academic-levels.js";

export const academic_cohorts = pgTable(
  "academic_cohorts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    academic_year_id: uuid("academic_year_id").notNull(),
    academic_program_id: uuid("academic_program_id"),
    academic_level_id: uuid("academic_level_id"),
    parent_cohort_id: uuid("parent_cohort_id"),
    name: text("name").notNull(),
    capacity: integer("capacity"),
    status: text("status", { enum: ["active", "archived"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (table) => [
    check("academic_cohorts_capacity_check", sql`${table.capacity} IS NULL OR ${table.capacity} > 0`),
    check("academic_cohorts_program_level_check", sql`${table.academic_level_id} IS NULL OR ${table.academic_program_id} IS NOT NULL`),
    check("academic_cohorts_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("academic_cohorts_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("academic_cohorts_unique_with_level").on(
      table.institution_id,
      table.academic_year_id,
      table.academic_program_id,
      table.academic_level_id,
      table.name,
    ).where(
      sql`${table.academic_program_id} IS NOT NULL AND ${table.academic_level_id} IS NOT NULL`,
    ),
    uniqueIndex("academic_cohorts_unique_program_only").on(
      table.institution_id,
      table.academic_year_id,
      table.academic_program_id,
      table.name,
    ).where(
      sql`${table.academic_program_id} IS NOT NULL AND ${table.academic_level_id} IS NULL`,
    ),
    uniqueIndex("academic_cohorts_unique_flat").on(
      table.institution_id,
      table.academic_year_id,
      table.name,
    ).where(
      sql`${table.academic_program_id} IS NULL AND ${table.academic_level_id} IS NULL`,
    ),
    uniqueIndex("academic_cohorts_parent_idx").on(table.parent_cohort_id),
    foreignKey({
      columns: [table.institution_id, table.academic_year_id],
      foreignColumns: [academic_years.institution_id, academic_years.id],
      name: "academic_cohorts_institution_year_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.academic_program_id],
      foreignColumns: [academic_programs.institution_id, academic_programs.id],
      name: "academic_cohorts_institution_program_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.academic_program_id, table.academic_level_id],
      foreignColumns: [academic_levels.institution_id, academic_levels.academic_program_id, academic_levels.id],
      name: "academic_cohorts_institution_program_level_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.parent_cohort_id],
      foreignColumns: [table.institution_id, table.id],
      name: "academic_cohorts_parent_fk",
    }).onDelete("restrict"),
  ],
);

export type AcademicCohort = typeof academic_cohorts.$inferSelect;
export type NewAcademicCohort = typeof academic_cohorts.$inferInsert;
