import { pgTable, uuid, text, date, uniqueIndex, check, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";

export const academicYearLifecycleStatusEnum = [
  "upcoming",
  "current",
  "closed",
] as const;

export const academic_years = pgTable(
  "academic_years",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    start_date: date("start_date").notNull(),
    end_date: date("end_date").notNull(),
    status: text("status", { enum: ["active", "archived"] })
      .notNull()
      .default("active"),
    lifecycle_status: text("lifecycle_status", { enum: academicYearLifecycleStatusEnum })
      .notNull()
      .default("upcoming"),
    ...timestamps,
  },
  (table) => [
    check("academic_years_date_check", sql`${table.start_date} <= ${table.end_date}`),
    check("academic_years_status_check", sql`${table.status} IN ('active', 'archived')`),
    check(
      "academic_years_lifecycle_status_check",
      sql`${table.lifecycle_status} IN ('upcoming', 'current', 'closed')`,
    ),
    check(
      "academic_years_lifecycle_status_archived_check",
      sql`NOT (${table.status} = 'archived' AND ${table.lifecycle_status} = 'current')`,
    ),
    uniqueIndex("academic_years_institution_name_unique").on(
      table.institution_id,
      table.name,
    ),
    uniqueIndex("academic_years_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("academic_years_institution_status_start_idx").on(
      table.institution_id,
      table.status,
      table.start_date,
    ),
    index("academic_years_institution_lifecycle_status_idx").on(
      table.institution_id,
      table.lifecycle_status,
    ),
  ],
);

export type AcademicYear = typeof academic_years.$inferSelect;
export type NewAcademicYear = typeof academic_years.$inferInsert;