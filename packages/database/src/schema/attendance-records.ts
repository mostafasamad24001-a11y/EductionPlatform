import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { offering_enrollments } from "./offering-enrollments.js";
import { scheduled_sessions } from "./scheduled-sessions.js";
import { timestamps } from "./schema.helpers.js";

/** Current attendance state for one offering enrollment in one session. */
export const attendance_records = pgTable(
  "attendance_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    scheduled_session_id: uuid("scheduled_session_id").notNull(),
    offering_enrollment_id: uuid("offering_enrollment_id").notNull(),
    status: text("status", { enum: ["present", "absent", "late", "excused"] }).notNull(),
    recorded_by_membership_id: uuid("recorded_by_membership_id").notNull(),
    ...timestamps,
  },
  (table) => [
    check("attendance_records_status_check", sql`${table.status} IN ('present', 'absent', 'late', 'excused')`),
    uniqueIndex("attendance_records_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("attendance_records_session_enrollment_unique").on(
      table.institution_id, table.scheduled_session_id, table.offering_enrollment_id,
    ),
    index("attendance_records_enrollment_session_idx").on(
      table.institution_id, table.offering_enrollment_id, table.scheduled_session_id,
    ),
    foreignKey({
      columns: [table.institution_id], foreignColumns: [institutions.id],
      name: "attendance_records_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id, table.scheduled_session_id],
      foreignColumns: [scheduled_sessions.institution_id, scheduled_sessions.subject_offering_id, scheduled_sessions.id],
      name: "attendance_records_institution_session_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id, table.offering_enrollment_id],
      foreignColumns: [offering_enrollments.institution_id, offering_enrollments.subject_offering_id, offering_enrollments.id],
      name: "attendance_records_institution_enrollment_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.recorded_by_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "attendance_records_institution_recorder_fk",
    }).onDelete("restrict"),
  ],
);

export type AttendanceRecord = typeof attendance_records.$inferSelect;
export type NewAttendanceRecord = typeof attendance_records.$inferInsert;
