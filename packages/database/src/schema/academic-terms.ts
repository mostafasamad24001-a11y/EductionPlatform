import { pgTable, uuid, text, date, integer, uniqueIndex, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { academic_years } from "./academic-years.js";

export const academic_terms = pgTable(
  "academic_terms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    academic_year_id: uuid("academic_year_id").notNull(),
    sequence: integer("sequence").notNull(),
    name: text("name").notNull(),
    start_date: date("start_date").notNull(),
    end_date: date("end_date").notNull(),
    status: text("status", { enum: ["active", "archived"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (table) => [
    check("academic_terms_date_check", sql`${table.start_date} <= ${table.end_date}`),
    check("academic_terms_sequence_check", sql`${table.sequence} > 0`),
    check("academic_terms_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("academic_terms_year_sequence_unique").on(
      table.academic_year_id,
      table.sequence,
    ),
    uniqueIndex("academic_terms_institution_year_name_unique").on(
      table.institution_id,
      table.academic_year_id,
      table.name,
    ),
    uniqueIndex("academic_terms_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    foreignKey({
      columns: [table.institution_id, table.academic_year_id],
      foreignColumns: [academic_years.institution_id, academic_years.id],
      name: "academic_terms_institution_year_fk",
    }).onDelete("restrict"),
  ],
);

export type AcademicTerm = typeof academic_terms.$inferSelect;
export type NewAcademicTerm = typeof academic_terms.$inferInsert;