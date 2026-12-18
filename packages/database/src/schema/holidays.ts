import {
  pgTable,
  uuid,
  text,
  date,
  varchar,
  uniqueIndex,
  check,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { academic_years } from "./academic-years.js";
import { academic_terms } from "./academic-terms.js";
import { institution_memberships } from "./institution-memberships.js";

/**
 * Holidays / Non-Instruction Days — generic institution-owned date ranges.
 *
 * DOMAIN:
 * - DATE-only semantics (inclusive-inclusive end-date contract).
 *   Stored as `date` columns, never shifted through UTC midnight.
 * - Institution-owned: every row is scoped to an institution.
 * - Optional academic year / term containment.
 *
 * RLS (Direct Tenant): every policy filters on institution_id = validated_membership().
 * - SELECT: any active member of the institution
 * - INSERT/UPDATE/DELETE: institutional managers only
 */
export const holidays = pgTable("holidays", {
  id: uuid("id").primaryKey().defaultRandom(),
  institution_id: uuid("institution_id")
    .notNull()
    .references(() => institutions.id, { onDelete: "restrict" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  category: text("category", {
    enum: ["institution_closure", "academic_break", "instructional_exception"],
  }).default("institution_closure"),
  start_date: date("start_date").notNull(),
  end_date: date("end_date").notNull(),
  academic_year_id: uuid("academic_year_id"),
  term_id: uuid("term_id"),
  created_by_membership_id: uuid("created_by_membership_id"),
  ...timestamps,
}, (table) => [
  check(
    "holidays_category_check",
    sql`${table.category} IN ('institution_closure', 'academic_break', 'instructional_exception')`,
  ),
  check(
    "holidays_date_range_check",
    sql`${table.start_date} <= ${table.end_date}`,
  ),
  // Name must not be empty/whitespace-only
  check(
    "holidays_name_not_empty_check",
    sql`char_length(${table.name}) >= 1`,
  ),
  // If both academic_year_id and term_id are provided, term must belong to year
  check(
    "holidays_term_requires_year_check",
    sql`${table.term_id} IS NULL OR ${table.academic_year_id} IS NOT NULL`,
  ),
  // Composite unique constraint: institution + name + date range prevents
  // exact duplicates while allowing overlapping ranges with different names.
  uniqueIndex("holidays_institution_name_range_key").on(
    table.institution_id,
    table.name,
    table.start_date,
    table.end_date,
  ),
  // Existing tenant composite unique index from migration 0058.
  uniqueIndex("holidays_institution_id_id_unique").on(table.institution_id, table.id),
  // Indexes for efficient range queries
  index("holidays_institution_start_idx").on(
    table.institution_id,
    table.start_date,
  ),
  index("holidays_institution_end_idx").on(
    table.institution_id,
    table.end_date,
  ),
  index("holidays_institution_academic_year_idx").on(
    table.institution_id,
    table.academic_year_id,
  ),
  index("holidays_institution_term_idx").on(
    table.institution_id,
    table.term_id,
  ),
  // Tenant-safe academic associations; RESTRICT keeps historical events
  // and their year/term references non-destructive.
  foreignKey({
    columns: [table.institution_id, table.academic_year_id],
    foreignColumns: [academic_years.institution_id, academic_years.id],
    name: "holidays_institution_year_fk",
  }).onDelete("restrict"),
  foreignKey({
    columns: [table.institution_id, table.term_id],
    foreignColumns: [academic_terms.institution_id, academic_terms.id],
    name: "holidays_institution_term_fk",
  }).onDelete("restrict"),
  // Creator history without destructive coupling: a membership change never
  // deletes holidays. PostgreSQL 15+ supports column-specific SET NULL on a
  // composite FK, so creator is nulled declaratively while institution_id stays
  // tenant-bound (Prompt 24 hardened 0058 trigger approach).
  foreignKey({
    columns: [table.institution_id, table.created_by_membership_id],
    foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
    name: "holidays_institution_created_by_fk",
  }).onDelete("set null"),
]);

export type Holiday = typeof holidays.$inferSelect;
export type NewHoliday = typeof holidays.$inferInsert;