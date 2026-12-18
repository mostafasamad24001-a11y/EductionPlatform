import {
  pgTable, uuid, text, date, time, integer, timestamp, uniqueIndex, index, check, foreignKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { institutions } from "./institutions.js";
import { subject_offerings } from "./subject-offerings.js";
import { rooms } from "./rooms.js";
import { session_types } from "./session-types.js";

export const scheduled_session_recurrence_rules = pgTable(
  "scheduled_session_recurrence_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    idempotency_key: uuid("idempotency_key").notNull(),
    frequency: text("frequency", { enum: ["weekly"] }).notNull().default("weekly"),
    interval_weeks: integer("interval_weeks").notNull(),
    starts_on: date("starts_on").notNull(),
    ends_on: date("ends_on"),
    occurrence_count: integer("occurrence_count"),
    start_time: time("start_time", { precision: 0 }).notNull(),
    end_time: time("end_time", { precision: 0 }).notNull(),
    location: text("location"),
    notes: text("notes"),
    room_id: uuid("room_id"),
    session_type_id: uuid("session_type_id"),
    generated_occurrence_count: integer("generated_occurrence_count").notNull(),
    generated_at: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("ssrr_frequency_check", sql`${table.frequency} = 'weekly'`),
    check("ssrr_interval_weeks_check", sql`${table.interval_weeks} BETWEEN 1 AND 4`),
    check("ssrr_time_check", sql`${table.start_time} < ${table.end_time}`),
    check("ssrr_termination_check", sql`(${table.ends_on} IS NULL) <> (${table.occurrence_count} IS NULL)`),
    check("ssrr_ends_on_check", sql`${table.ends_on} IS NULL OR (${table.ends_on} >= ${table.starts_on} AND (${table.ends_on} - ${table.starts_on}) <= 365)`),
    check("ssrr_occurrence_count_check", sql`${table.occurrence_count} IS NULL OR ${table.occurrence_count} BETWEEN 1 AND 64`),
    check("ssrr_generated_count_check", sql`${table.generated_occurrence_count} BETWEEN 1 AND 64`),
    uniqueIndex("ssrr_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("ssrr_institution_idempotency_key_unique").on(table.institution_id, table.idempotency_key),
    index("ssrr_list_idx").on(table.institution_id, table.created_at.desc(), table.id.desc()),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "ssrr_institution_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.room_id],
      foreignColumns: [rooms.institution_id, rooms.id],
      name: "ssrr_institution_room_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.session_type_id],
      foreignColumns: [session_types.institution_id, session_types.id],
      name: "ssrr_institution_session_type_fk",
    }).onDelete("restrict"),
  ],
);

export type ScheduledSessionRecurrenceRule = typeof scheduled_session_recurrence_rules.$inferSelect;
export type NewScheduledSessionRecurrenceRule = typeof scheduled_session_recurrence_rules.$inferInsert;
