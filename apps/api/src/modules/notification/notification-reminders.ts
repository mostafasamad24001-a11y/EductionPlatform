/**
 * Prompt 6 — reminder policy contracts and the PRODUCTION reminder registry.
 *
 * Layer separation (absolute):
 *   REMINDER  = a source-driven decision "at instant T, if the source is
 *               still valid, materialize ONE canonical Notification"
 *   RETRY     = "attempt N+1 of an EXISTING delivery intent becomes due at T"
 *   DELIVERY  = provider invocation (intent + attempt + provider result)
 * A reminder NEVER invokes a provider, NEVER creates a delivery attempt and
 * is NEVER a retry of anything: it only produces a Notification, and the
 * delivery layer then decides channels, exactly as for any other producer.
 *
 * ---------------------------------------------------------------------------
 * SOURCE AUDIT — the production registry below is DELIBERATELY EMPTY.
 * ---------------------------------------------------------------------------
 * No source-backed reminder type exists yet in this repository:
 *  - NOTIFICATIONS-PLAN.md §11 records reminders as DEFERRED, and quiet hours
 *    / digests as OUT OF SCOPE,
 *  - attendance-intelligence.service.ts states scheduled reminders are not
 *    implemented (the attendance module computes risk, it never schedules),
 *  - no master-architecture document in this repository defines a reminder
 *    type or an offset (24h/1h style numbers are not invented here).
 * Therefore Prompt 6 ships the complete machinery — schedule row, durable
 * claim/lease, due processor, revalidate-at-due-time, reschedule, cancel and
 * dedupe — with ZERO registered types. Registering a type requires a source
 * domain that owns the offset and the recipient rule; tests exercise the
 * machinery through an injected fixture policy and report reminder-BEHAVIOR
 * assertions as N/A with the source citation above.
 */

import type { DbExecutor } from "../../lib/db/db-executor.js";

/**
 * Bounded cancellation reasons — mirrors the DB CHECK
 * `notification_reminder_schedules_reason_ck` exactly (never free text).
 */
export type ReminderCancelReason =
  | "source_cancelled"
  | "source_rescheduled"
  | "source_completed"
  | "recipient_ineligible"
  | "policy_suppressed";

/** What a policy receives when a schedule becomes due (all server fields). */
export interface ReminderScheduleSnapshot {
  readonly id: string;
  readonly institutionId: string;
  readonly reminderType: string;
  readonly sourceKind: string;
  readonly sourceId: string;
  readonly sourceFingerprint: string;
  readonly scheduledFor: Date;
}

/**
 * Content of the canonical Notification a policy materializes. Recipients are
 * resolved by the policy's SOURCE-backed resolver at due time (never stored
 * on the schedule row), and the actual row is written through the ordinary
 * Notification creation path (same dedupe, same recipient fan-out).
 */
export interface ReminderNotificationPayload {
  readonly eventType: string;
  readonly title: string;
  readonly body: string;
  readonly targetPath: string;
  readonly recipientMembershipIds: readonly string[];
}

export type ReminderDecision =
  /** Source still valid -> create exactly one Notification. */
  | { readonly action: "materialize"; readonly notification: ReminderNotificationPayload }
  /** Source no longer eligible -> end the schedule, never a failure. */
  | { readonly action: "cancel"; readonly reason: ReminderCancelReason }
  /** Source occurrence moved -> same row, new canonical instant. */
  | {
      readonly action: "reschedule";
      readonly scheduledFor: Date;
      readonly fingerprint: string;
    };

/**
 * One reminder type. `revalidate` runs at DUE TIME under the processor's
 * claim (lease held), which is what makes "cancel/archived/no longer eligible"
 * a live check instead of a stale stored decision.
 */
export interface ReminderPolicy {
  /** Registry identity — stored in `notification_reminder_schedules.reminder_type`. */
  readonly reminderType: string;
  /** Source domain kind this policy is scoped to (server-side validation). */
  readonly sourceKind: string;
  /** Pure revalidation: decides cancel / reschedule / materialize. */
  revalidate(
    db: DbExecutor,
    schedule: ReminderScheduleSnapshot,
  ): Promise<ReminderDecision>;
}

/**
 * PRODUCTION reminder registry — EMPTY (see the source audit in the header).
 * Nothing may be appended without a source-owned offset and recipient rule.
 * The processor accepts an injected policy list so tests can exercise the
 * machinery without touching this array.
 */
export const REMINDER_POLICIES: readonly ReminderPolicy[] = [];

/** Look up a policy; an unknown type is handled as `policy_suppressed`. */
export function findReminderPolicy(
  reminderType: string,
  policies: readonly ReminderPolicy[] = REMINDER_POLICIES,
): ReminderPolicy | null {
  return policies.find((policy) => policy.reminderType === reminderType) ?? null;
}

/**
 * Semantic identity of a schedule: tenant + policy + source occurrence.
 * Mirrors the Notifications dedupe model ((institution, source, event_type))
 * and is the value stored in the UNIQUE `dedupe_key` column, so a duplicate
 * schedule request, a repeated processor run and a crash-restart all collapse
 * onto one row.
 */
export function buildReminderDedupeKey(input: {
  institutionId: string;
  reminderType: string;
  sourceKind: string;
  sourceId: string;
}): string {
  return [
    input.institutionId,
    input.reminderType,
    input.sourceKind,
    input.sourceId,
  ].join("|");
}
