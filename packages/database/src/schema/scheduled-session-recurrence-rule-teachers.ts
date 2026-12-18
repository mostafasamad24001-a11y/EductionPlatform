import { pgTable, uuid, timestamp, uniqueIndex, foreignKey } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { scheduled_session_recurrence_rules } from "./scheduled-session-recurrence-rules.js";

export const scheduled_session_recurrence_rule_teachers = pgTable(
  "scheduled_session_recurrence_rule_teachers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    recurrence_rule_id: uuid("recurrence_rule_id").notNull(),
    institution_membership_id: uuid("institution_membership_id").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ssrrt_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("ssrrt_rule_membership_unique").on(
      table.institution_id, table.recurrence_rule_id, table.institution_membership_id,
    ),
    foreignKey({
      columns: [table.institution_id, table.recurrence_rule_id],
      foreignColumns: [scheduled_session_recurrence_rules.institution_id, scheduled_session_recurrence_rules.id],
      name: "ssrrt_institution_rule_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.institution_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "ssrrt_institution_membership_fk",
    }).onDelete("restrict"),
  ],
);

export type ScheduledSessionRecurrenceRuleTeacher = typeof scheduled_session_recurrence_rule_teachers.$inferSelect;
