import { relations, sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";

/**
 * Notification reminder schedules — durable, typed, source-backed schedule
 * rows for FUTURE notification materialization.
 *
 * Layer separation (absolute):
 *   REMINDER SCHEDULE  = "at instant T, if the source is still valid, turn
 *                        this source occurrence into ONE canonical
 *                        Notification"  (this table)
 *   RETRY SCHEDULE     = "attempt N+1 of an EXISTING delivery intent becomes
 *                        due at T"      (notification_delivery_intents.next_attempt_at)
 * They are never the same thing: a retry never creates a Notification, a
 * reminder never re-invokes a provider.
 *
 * Shape rules:
 * - ONE row per (reminder policy, source occurrence): `dedupe_key` is that
 *   semantic identity and is UNIQUE — a repeated processor run, a duplicate
 *   schedule request and a crash-restart all collapse onto one row. A source
 *   date change UPDATES this row (new scheduled_for + fingerprint), so the
 *   old instant can never fire. Recipients are NOT stored here: the source's
 *   canonical recipient resolution runs at materialization time and fans out
 *   through `notification_recipients`, exactly like every other Notification.
 * - No arbitrary execution payload: no message body, no freeform cron, no
 *   handler name, no provider field, no contact data. Only what the source
 *   needs to be revalidated: kind, id, and a source time/version
 *   fingerprint.
 * - `scheduled_for` is a SERVER-derived canonical instant (UTC), never a
 *   client-supplied value.
 * - Processing claim uses the same DB-safe lease pair as delivery retries.
 * - Becomes `materialized` the moment the canonical Notification row exists;
 *   external channel failures afterwards belong to the delivery intent, never
 *   back to this row.
 */
export const notification_reminder_schedules = pgTable(
  "notification_reminder_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Tenant of the validated source — server-resolved, RLS anchor. */
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    /** Reminder policy key (registry identity), e.g. a source-backed type. */
    reminder_type: text("reminder_type").notNull(),
    /** Source domain kind (assignment / assessment / calendar_event / ...). */
    source_kind: text("source_kind").notNull(),
    /** Source entity id — the entity whose validity is re-checked at due time. */
    source_id: uuid("source_id").notNull(),
    /**
     * Source time/version fingerprint captured when the schedule was written
     * (or last rescheduled). If the source has since changed, the schedule is
     * stale and is cancelled instead of firing at the old instant.
     */
    source_fingerprint: text("source_fingerprint").notNull(),
    /** Canonical instant the reminder becomes due (server clock only). */
    scheduled_for: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    state: text("state", {
      enum: ["scheduled", "processing", "materialized", "cancelled"],
    })
      .notNull()
      .default("scheduled"),
    /** Semantic identity: policy + source occurrence (see header). */
    dedupe_key: text("dedupe_key").notNull(),
    /** Claim/lease pair — same semantics as the delivery intent lease. */
    lease_token: uuid("lease_token"),
    lease_until: timestamp("lease_until", { withTimezone: true }),
    /** Set when the canonical Notification was created from this schedule. */
    processed_at: timestamp("processed_at", { withTimezone: true }),
    cancelled_at: timestamp("cancelled_at", { withTimezone: true }),
    /**
     * Bounded operational reason (never free text, never contact/body data):
     * source_cancelled | source_rescheduled | source_completed |
     * recipient_ineligible | policy_suppressed
     */
    cancellation_reason: text("cancellation_reason"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("notification_reminder_schedules_institution_id_id_unique").on(table.institution_id, table.id),
    // One logical reminder per source occurrence — the duplicate guard.
    uniqueIndex("notification_reminder_schedules_dedupe_key_unique").on(table.dedupe_key),
    // Due-work query: (state, scheduled_for) serves the claim scan in index
    // order; cancellation never scans it.
    index("notification_reminder_schedules_due_idx").on(table.state, table.scheduled_for),
    // Reschedule / cancellation lookup when a source mutation lands.
    index("notification_reminder_schedules_source_idx").on(table.source_kind, table.source_id),
    check(
      "notification_reminder_schedules_type_len_ck",
      sql`char_length(${table.reminder_type}) >= 1 AND char_length(${table.reminder_type}) <= 100`,
    ),
    check(
      "notification_reminder_schedules_source_kind_len_ck",
      sql`char_length(${table.source_kind}) >= 1 AND char_length(${table.source_kind}) <= 50`,
    ),
    check(
      "notification_reminder_schedules_fingerprint_len_ck",
      sql`char_length(${table.source_fingerprint}) >= 1 AND char_length(${table.source_fingerprint}) <= 200`,
    ),
    check(
      "notification_reminder_schedules_dedupe_len_ck",
      sql`char_length(${table.dedupe_key}) >= 1 AND char_length(${table.dedupe_key}) <= 250`,
    ),
    // Claim/lease fields are a pair.
    check(
      "notification_reminder_schedules_lease_ck",
      sql`((${table.lease_until} IS NULL) AND (${table.lease_token} IS NULL)) OR ((${table.lease_until} IS NOT NULL) AND (${table.lease_token} IS NOT NULL))`,
    ),
    // Terminal bookkeeping stays coherent: a materialized schedule has a
    // timestamp, a cancelled schedule has a timestamp and a bounded reason,
    // and neither can be combined.
    check(
      "notification_reminder_schedules_processed_ck",
      sql`(${table.processed_at} IS NULL) OR (${table.state} = 'materialized')`,
    ),
    check(
      "notification_reminder_schedules_cancelled_ck",
      sql`(${table.cancelled_at} IS NULL) OR (${table.state} = 'cancelled')`,
    ),
    check(
      "notification_reminder_schedules_reason_ck",
      sql`(${table.cancellation_reason} IS NULL) AND (${table.state} <> 'cancelled') OR ((${table.cancellation_reason} IS NOT NULL) AND (${table.state} = 'cancelled') AND (${table.cancellation_reason} IN ('source_cancelled', 'source_rescheduled', 'source_completed', 'recipient_ineligible', 'policy_suppressed')))`,
    ),
  ],
);

export type NotificationReminderSchedule =
  typeof notification_reminder_schedules.$inferSelect;
export type NewNotificationReminderSchedule =
  typeof notification_reminder_schedules.$inferInsert;

export const notificationReminderScheduleRelations = relations(
  notification_reminder_schedules,
  ({ one }) => ({
    institution: one(institutions, {
      fields: [notification_reminder_schedules.institution_id],
      references: [institutions.id],
    }),
  }),
);
