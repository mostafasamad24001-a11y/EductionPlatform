import { pgTable, uuid, text, date, time, uniqueIndex, index, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { subject_offerings } from "./subject-offerings.js";
import { scheduled_session_recurrence_rules } from "./scheduled-session-recurrence-rules.js";
import { rooms } from "./rooms.js";
import { session_types } from "./session-types.js";

/**
 * Scheduled sessions — concrete teaching occurrences on specific dates.
 *
 * Each row represents one session with a specific date, time range, and
 * optional location for a subject offering. Teachers are explicitly assigned
 * at the session level via scheduled_session_teachers, not derived from
 * current TeachingAssignments.
 */
export const scheduled_sessions = pgTable(
  "scheduled_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    date: date("date").notNull(),
    start_time: time("start_time", { precision: 0 }).notNull(),
    end_time: time("end_time", { precision: 0 }).notNull(),
    location: text("location"),
    notes: text("notes"),
    room_id: uuid("room_id"),
    session_type_id: uuid("session_type_id"),
    recurrence_rule_id: uuid("recurrence_rule_id"),
    recurrence_occurrence_date: date("recurrence_occurrence_date"),
    status: text("status", { enum: ["scheduled", "cancelled"] })
      .notNull()
      .default("scheduled"),
    ...timestamps,
  },
  (table) => [
    check("scheduled_sessions_status_check", sql`${table.status} IN ('scheduled', 'cancelled')`),
    check("scheduled_sessions_time_check", sql`${table.start_time} < ${table.end_time}`),
    check(
      "scheduled_sessions_recurrence_origin_pair_check",
      sql`(${table.recurrence_rule_id} IS NULL AND ${table.recurrence_occurrence_date} IS NULL) OR (${table.recurrence_rule_id} IS NOT NULL AND ${table.recurrence_occurrence_date} IS NOT NULL)`,
    ),
    uniqueIndex("scheduled_sessions_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("scheduled_sessions_institution_offering_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.id,
    ),
    uniqueIndex("scheduled_sessions_offering_date_time_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.date,
      table.start_time,
    ),
    uniqueIndex("scheduled_sessions_recurrence_rule_occurrence_unique").on(
      table.institution_id,
      table.recurrence_rule_id,
      table.recurrence_occurrence_date,
    ),
    index("scheduled_sessions_recurrence_rule_idx").on(
      table.institution_id,
      table.recurrence_rule_id,
    ),
    index("scheduled_sessions_institution_date_idx").on(
      table.institution_id,
      table.date,
    ),
    index("scheduled_sessions_room_conflict_idx")
      .on(table.institution_id, table.room_id, table.date, table.start_time)
      .where(sql`${table.room_id} IS NOT NULL AND ${table.status} = 'scheduled'`),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "scheduled_sessions_institution_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.room_id],
      foreignColumns: [rooms.institution_id, rooms.id],
      name: "scheduled_sessions_institution_room_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.session_type_id],
      foreignColumns: [session_types.institution_id, session_types.id],
      name: "scheduled_sessions_institution_session_type_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.recurrence_rule_id],
      foreignColumns: [scheduled_session_recurrence_rules.institution_id, scheduled_session_recurrence_rules.id],
      name: "scheduled_sessions_institution_recurrence_rule_fk",
    }).onDelete("restrict"),
  ],
);

export type ScheduledSession = typeof scheduled_sessions.$inferSelect;
export type NewScheduledSession = typeof scheduled_sessions.$inferInsert;
