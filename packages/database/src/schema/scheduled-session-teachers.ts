import { pgTable, uuid, timestamp, uniqueIndex, index, foreignKey } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { scheduled_sessions } from "./scheduled-sessions.js";

/**
 * Scheduled session teachers — session-level teacher assignments.
 *
 * Stores institution_membership_id directly (no FK to teaching_assignments)
 * so that historical teacher identity remains stable when a TeachingAssignment
 * is later deleted. New teacher associations still require a current valid
 * TeachingAssignment at the service level.
 */
export const scheduled_session_teachers = pgTable(
  "scheduled_session_teachers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    scheduled_session_id: uuid("scheduled_session_id").notNull(),
    institution_membership_id: uuid("institution_membership_id").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("scheduled_session_teachers_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("scheduled_session_teachers_session_membership_unique").on(
      table.institution_id,
      table.scheduled_session_id,
      table.institution_membership_id,
    ),
    index("scheduled_session_teachers_institution_membership_idx").on(
      table.institution_id,
      table.institution_membership_id,
    ),
    foreignKey({
      columns: [table.institution_id, table.scheduled_session_id],
      foreignColumns: [scheduled_sessions.institution_id, scheduled_sessions.id],
      name: "sst_institution_session_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.institution_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "sst_institution_membership_fk",
    }).onDelete("restrict"),
  ],
);

export type ScheduledSessionTeacher = typeof scheduled_session_teachers.$inferSelect;
export type NewScheduledSessionTeacher = typeof scheduled_session_teachers.$inferInsert;
