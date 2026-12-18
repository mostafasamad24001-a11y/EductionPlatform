import { sql } from "drizzle-orm";
import { check, date, foreignKey, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { scheduled_session_recurrence_rules } from "./scheduled-session-recurrence-rules.js";
import { timestamps } from "./schema.helpers.js";

export const scheduled_session_recurrence_exceptions = pgTable(
  "scheduled_session_recurrence_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    recurrence_rule_id: uuid("recurrence_rule_id").notNull(),
    recurrence_occurrence_date: date("recurrence_occurrence_date").notNull(),
    kind: text("kind", {
      enum: ["cancelled", "rescheduled", "modified", "deleted"],
    }).notNull(),
    ...timestamps,
  },
  (table) => [
    check(
      "ssre_kind_check",
      sql`${table.kind} IN ('cancelled', 'rescheduled', 'modified', 'deleted')`,
    ),
    uniqueIndex("ssre_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("ssre_rule_occurrence_unique").on(
      table.institution_id,
      table.recurrence_rule_id,
      table.recurrence_occurrence_date,
    ),
    foreignKey({
      columns: [table.institution_id, table.recurrence_rule_id],
      foreignColumns: [
        scheduled_session_recurrence_rules.institution_id,
        scheduled_session_recurrence_rules.id,
      ],
      name: "ssre_institution_recurrence_rule_fk",
    }).onDelete("restrict"),
  ],
);

export type ScheduledSessionRecurrenceException =
  typeof scheduled_session_recurrence_exceptions.$inferSelect;
export type NewScheduledSessionRecurrenceException =
  typeof scheduled_session_recurrence_exceptions.$inferInsert;
