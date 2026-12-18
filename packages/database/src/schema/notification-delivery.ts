import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { notifications } from "./notifications.js";

/**
 * Notification delivery intents — one logical external delivery unit per
 * (notification, channel). IN_APP is NOT modeled here: the committed
 * Notification row itself is the in-app materialization (read/unread lives
 * on notification_recipients and is independent of external delivery).
 *
 * Status semantics:
 * - ready             : intent exists, no completed attempt yet (initial
 *                       state).
 * - succeeded         : provider accepted the message (attempt succeeded).
 *                       Terminal for this logical delivery.
 * - failed_retryable  : last attempt failed with a transient category AND a
 *                       canonical retry decision scheduled the next attempt
 *                       (`next_attempt_at` set) or the retry budget is spent
 *                       (then the intent is moved to `exhausted`).
 * - failed_permanent  : last attempt failed with a terminal category (invalid
 *                       destination / permanent provider rejection). Terminal:
 *                       `next_attempt_at` stays NULL forever.
 * - exhausted         : retryable category, but the canonical max-attempt rule
 *                       was reached. Terminal, no further automatic attempt.
 * - uncertain         : provider outcome is unknown (attempt still
 *                       `in_progress` past the lease) and automatic
 *                       reconciliation could not resolve it. Operational
 *                       state: NO automatic attempt ever runs again — a blind
 *                       resend could duplicate a real-world communication.
 *
 * Retry state lives on the intent (ONE source of truth — no generic jobs
 * table): a scheduled retry is exactly `status = 'failed_retryable'` with a
 * non-null `next_attempt_at`. A claim is exactly `lease_token`+`lease_until`
 * held together (both NULL when free). DB CHECKs enforce that only
 * retryable intents can carry a schedule, so every terminal state is
 * guaranteed to have no future attempt.
 *
 * Suppression and ineligibility are represented by ABSENCE of an intent:
 * a preference-disabled optional channel or a mandatory channel with no
 * eligible recipient produces no intent row — never a "failed" row.
 * This keeps "suppressed" from ever being misclassified as "provider
 * failure".
 */
export const notification_delivery_intents = pgTable(
  "notification_delivery_intents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notification_id: uuid("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    channel: text("channel", { enum: ["email", "sms", "push"] }).notNull(),
    status: text("status", {
      enum: [
        "ready",
        "succeeded",
        "failed_retryable",
        "failed_permanent",
        "exhausted",
        "uncertain",
      ],
    })
      .notNull()
      .default("ready"),
    last_error_code: text("last_error_code"),
    /**
     * SERVER-OWNED retry schedule: the instant attempt N+1 becomes due.
     * Never client-supplied, never derived from browser time. NULL on every
     * non-retryable state (enforced below) — success, permanent failure,
     * exhaustion and uncertainty all leave no future attempt behind.
     */
    next_attempt_at: timestamp("next_attempt_at", { withTimezone: true }),
    /**
     * Claim/lease pair (server-generated, never client-controlled, never
     * exposed publicly): lets concurrent due-work processors claim the same
     * due intent safely, bounds crash recovery by `lease_until`, and lets a
     * stale worker's completion be rejected by a token comparison.
     */
    lease_token: uuid("lease_token"),
    lease_until: timestamp("lease_until", { withTimezone: true }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Semantic idempotency: exactly ONE logical intent per
    // (notification, channel). Concurrent or repeated orchestration of the
    // same notification can never create duplicate external send units.
    uniqueIndex("notification_delivery_intents_notification_channel_unique").on(
      table.notification_id,
      table.channel,
    ),
    // Prompt 6 discoverability: find retryable work without a polling scan.
    index("notification_delivery_intents_status_idx").on(table.status),
    index("notification_delivery_intents_channel_status_idx").on(table.channel, table.status),
    // Prompt 6 due-work query: (status, next_attempt_at) serves
    //   WHERE status = 'failed_retryable' AND next_attempt_at <= now
    // in index order — no full-table scan, no attempt table scan.
    index("notification_delivery_intents_due_idx").on(table.status, table.next_attempt_at),
    // Only a retryable intent may carry a schedule: this single check makes
    // "terminal state => no future retry" a database guarantee (success,
    // permanent failure, exhaustion and uncertainty all keep it NULL).
    check(
      "notification_delivery_intents_retry_schedule_ck",
      sql`(${table.next_attempt_at} IS NULL) OR (${table.status} = 'failed_retryable')`,
    ),
    // Claim/lease fields are a pair: a half-populated claim is never valid.
    check(
      "notification_delivery_intents_lease_ck",
      sql`((${table.lease_until} IS NULL) AND (${table.lease_token} IS NULL)) OR ((${table.lease_until} IS NOT NULL) AND (${table.lease_token} IS NOT NULL))`,
    ),
  ],
);

/**
 * Notification delivery attempts — one concrete provider invocation.
 *
 * Attempt #1 is the initial send (Prompt 5). Prompt 6 may append attempt
 * #2+ to the SAME intent; retries never create a new Notification and never
 * a new intent.
 *
 * Crash-window contract: an attempt row is committed with status
 * 'in_progress' BEFORE the provider is invoked. If the process dies before
 * the result is persisted the attempt stays 'in_progress' — a recognizable
 * uncertain state. Nothing resends blindly: Prompt 6 reconciles with AT MOST
 * ONE idempotent replay of the SAME request (same provider idempotency key
 * derived from intent_id + attempt_number), recorded by `reconciled_at`
 * before that replay starts. A second unresolved outcome parks the intent in
 * the terminal `uncertain` state instead of ever risking a duplicate
 * real-world delivery. Exactly-once is guaranteed at the DB layer (unique
 * intent+attempt_number); the provider boundary is at-least-once unless the
 * adapter honours idempotency keys.
 *
 * Privacy: no raw destination (email/phone/token), no provider response
 * payload, no notification body copy, and no secrets are ever stored here.
 * Only normalized status, a safe normalized error code, and the (optional,
 * non-sensitive) provider message id.
 */
export const notification_delivery_attempts = pgTable(
  "notification_delivery_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    intent_id: uuid("intent_id")
      .notNull()
      .references(() => notification_delivery_intents.id, { onDelete: "cascade" }),
    attempt_number: integer("attempt_number").notNull(),
    provider: text("provider").notNull(),
    status: text("status", {
      enum: ["in_progress", "succeeded", "failed"],
    }).notNull(),
    provider_message_id: text("provider_message_id"),
    error_code: text("error_code"),
    retryable: boolean("retryable"),
    started_at: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completed_at: timestamp("completed_at", { withTimezone: true }),
    /**
     * Prompt 6 reconciliation marker: set (server time) immediately BEFORE
     * the single idempotent replay of an already-reserved attempt whose
     * outcome is unknown. NULL = never reconciled. Its presence bounds
     * automatic uncertainty handling to exactly one safe replay.
     */
    reconciled_at: timestamp("reconciled_at", { withTimezone: true }),
  },
  (table) => [
    // One attempt row per sequence position — two workers can never reserve
    // "attempt #1" for the same intent.
    uniqueIndex("notification_delivery_attempts_intent_attempt_unique").on(
      table.intent_id,
      table.attempt_number,
    ),
    index("notification_delivery_attempts_intent_idx").on(table.intent_id, table.started_at.desc()),
  ],
);

export type NotificationDeliveryIntent = typeof notification_delivery_intents.$inferSelect;
export type NewNotificationDeliveryIntent = typeof notification_delivery_intents.$inferInsert;
export type NotificationDeliveryAttempt = typeof notification_delivery_attempts.$inferSelect;
export type NewNotificationDeliveryAttempt = typeof notification_delivery_attempts.$inferInsert;

export const notificationDeliveryRelations = relations(
  notification_delivery_intents,
  ({ many }) => ({
    attempts: many(notification_delivery_attempts),
  }),
);

export const notificationDeliveryAttemptRelations = relations(
  notification_delivery_attempts,
  ({ one }) => ({
    intent: one(notification_delivery_intents, {
      fields: [notification_delivery_attempts.intent_id],
      references: [notification_delivery_intents.id],
    }),
  }),
);
