import { pgTable, uuid, integer, timestamp, uniqueIndex, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { institutions } from "./institutions.js";
import { scheduled_session_recurrence_rules } from "./scheduled-session-recurrence-rules.js";

export const scheduled_session_recurrence_rule_weekdays = pgTable(
  "scheduled_session_recurrence_rule_weekdays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    recurrence_rule_id: uuid("recurrence_rule_id").notNull(),
    weekday: integer("weekday").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("ssrrw_weekday_check", sql`${table.weekday} BETWEEN 1 AND 7`),
    uniqueIndex("ssrrw_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("ssrrw_rule_weekday_unique").on(table.institution_id, table.recurrence_rule_id, table.weekday),
    foreignKey({
      columns: [table.institution_id, table.recurrence_rule_id],
      foreignColumns: [scheduled_session_recurrence_rules.institution_id, scheduled_session_recurrence_rules.id],
      name: "ssrrw_institution_rule_fk",
    }).onDelete("restrict"),
  ],
);

export type ScheduledSessionRecurrenceRuleWeekday = typeof scheduled_session_recurrence_rule_weekdays.$inferSelect;
