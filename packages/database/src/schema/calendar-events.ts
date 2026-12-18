import {
  pgTable,
  uuid,
  text,
  date,
  timestamp,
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
 * Calendar Events — generic institution-owned date/time events.
 *
 * DOMAIN SEPARATION (permanent, Phase 4 Prompt 4):
 * - `calendar_events` holds GENERIC institution events (events, meetings,
 *   deadlines, exam-calendar entries, activities, milestones).
 * - `scheduled_sessions` (+ recurrence tables) remains the RECURRING
 *   INSTRUCTIONAL TIMETABLE domain and is untouched by this table.
 *   Timetable rows are never copied here. Assignment due dates and
 *   assessment dates are never copied here either — a later unified
 *   READ MODEL composes the sources without duplicated rows.
 *
 * TEMPORAL SEMANTICS (mode is explicit, never inferred):
 * - all_day: DATE-ONLY. `all_day_start_date`/`all_day_end_date` are
 *   canonical institution-local civil dates with an INCLUSIVE-INCLUSIVE
 *   contract (mirrors academic_years / academic_terms start..end).
 *   Date-only values are stored as `date` and are never shifted through
 *   UTC midnight.
 * - timed: INSTANT. `starts_at`/`ends_at` are canonical UTC `timestamptz`
 *   instants. Clients submit institution-local wall clock; the API converts
 *   using the institution IANA timezone. Institution-local display changes
 *   if the institution timezone changes; the stored instants do not.
 *
 * A CHECK constraint guarantees the two modes can never coexist on one row.
 *
 * ACADEMIC CONTEXT is optional: a generic institution event may exist
 * outside any academic year. When present, composite FKs keep Year/Term
 * tenant-safe, and `term_id` requires `academic_year_id`.
 */
export const calendar_events = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    location: varchar("location", { length: 255 }),
    event_type: text("event_type", {
      enum: ["general", "academic", "exam", "deadline", "meeting", "activity"],
    })
      .notNull()
      .default("general"),
    temporal_mode: text("temporal_mode", { enum: ["all_day", "timed"] })
      .notNull(),
    all_day_start_date: date("all_day_start_date"),
    all_day_end_date: date("all_day_end_date"),
    starts_at: timestamp("starts_at", { withTimezone: true }),
    ends_at: timestamp("ends_at", { withTimezone: true }),
    academic_year_id: uuid("academic_year_id"),
    term_id: uuid("term_id"),
    created_by_membership_id: uuid("created_by_membership_id"),
    ...timestamps,
  },
  (table) => [
    check(
      "calendar_events_event_type_check",
      sql`${table.event_type} IN ('general', 'academic', 'exam', 'deadline', 'meeting', 'activity')`,
    ),
    check(
      "calendar_events_temporal_mode_check",
      sql`${table.temporal_mode} IN ('all_day', 'timed')`,
    ),
    // Mode-field exclusivity: all_day ⇔ date fields present + instants null;
    // timed ⇔ instants present + date fields null. No hybrid state is legal.
    check(
      "calendar_events_temporal_fields_check",
      sql`(${table.temporal_mode} = 'all_day' AND ${table.all_day_start_date} IS NOT NULL AND ${table.all_day_end_date} IS NOT NULL AND ${table.starts_at} IS NULL AND ${table.ends_at} IS NULL) OR (${table.temporal_mode} = 'timed' AND ${table.all_day_start_date} IS NULL AND ${table.all_day_end_date} IS NULL AND ${table.starts_at} IS NOT NULL AND ${table.ends_at} IS NOT NULL)`,
    ),
    // Inclusive-inclusive all-day range: end date on or after start date.
    check(
      "calendar_events_all_day_range_check",
      sql`${table.temporal_mode} <> 'all_day' OR ${table.all_day_start_date} <= ${table.all_day_end_date}`,
    ),
    // Timed events must be strictly positive-length instants.
    check(
      "calendar_events_timed_range_check",
      sql`${table.temporal_mode} <> 'timed' OR ${table.starts_at} < ${table.ends_at}`,
    ),
    // A term association requires the year association it belongs to.
    check(
      "calendar_events_term_requires_year_check",
      sql`${table.term_id} IS NULL OR ${table.academic_year_id} IS NOT NULL`,
    ),
    check(
      "calendar_events_title_length_check",
      sql`char_length(${table.title}) BETWEEN 1 AND 255`,
    ),
    check(
      "calendar_events_description_length_check",
      sql`${table.description} IS NULL OR char_length(${table.description}) <= 4000`,
    ),
    check(
      "calendar_events_location_length_check",
      sql`${table.location} IS NULL OR char_length(${table.location}) <= 255`,
    ),
    uniqueIndex("calendar_events_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    // Range-read support (all-day branch and timed branch of the overlap OR).
    index("calendar_events_institution_all_day_start_idx").on(
      table.institution_id,
      table.all_day_start_date,
    ),
    index("calendar_events_institution_starts_at_idx").on(
      table.institution_id,
      table.starts_at,
    ),
    index("calendar_events_institution_year_idx").on(
      table.institution_id,
      table.academic_year_id,
    ),
    index("calendar_events_institution_type_idx").on(
      table.institution_id,
      table.event_type,
    ),
    // Tenant-safe academic associations; RESTRICT keeps historical events
    // and their year/term references non-destructive.
    foreignKey({
      columns: [table.institution_id, table.academic_year_id],
      foreignColumns: [academic_years.institution_id, academic_years.id],
      name: "calendar_events_institution_year_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.term_id],
      foreignColumns: [academic_terms.institution_id, academic_terms.id],
      name: "calendar_events_institution_term_fk",
    }).onDelete("restrict"),
    // Creator history without destructive coupling: a membership change never
    // deletes calendar events. PostgreSQL 15+ supports column-specific SET NULL on a
    // composite FK, so creator is nulled declaratively while institution_id stays
    // tenant-bound (Prompt 24 hardened 0058 trigger approach).
    foreignKey({
      columns: [table.institution_id, table.created_by_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "calendar_events_institution_created_by_fk",
    }).onDelete("set null"),
  ],
);

export type CalendarEvent = typeof calendar_events.$inferSelect;
export type NewCalendarEvent = typeof calendar_events.$inferInsert;
