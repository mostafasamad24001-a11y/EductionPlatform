/**
 * Prompt 6 — reminder SCHEDULE writes (the source-facing, programmatic API).
 *
 * These functions are the only way a source domain creates, moves or ends a
 * reminder schedule. There is NO public HTTP route for them: no client can
 * set `scheduled_for`, `state`, `lease_*` or `dedupe_key`.
 *
 * Durability + idempotency model:
 *  - schedule    : create-or-refresh. One row per (tenant, policy, source
 *                  occurrence) via the UNIQUE `dedupe_key`; a repeat call
 *                  converges on the same row. A `materialized` row is never
 *                  re-armed (that reminder already happened); a `cancelled`
 *                  row may be re-armed by a source that becomes eligible
 *                  again.
 *  - reschedule  : source time change. Updates ONLY a pending (`scheduled`)
 *                  row — the old instant stops existing for that row, so the
 *                  previous instant can never fire.
 *  - cancel      : source completed / cancelled / archived. One UPDATE ends
 *                  every pending row of that source occurrence; already
 *                  materialized rows are untouched (a sent notification is
 *                  never recalled).
 *
 * Nothing here reads provider state, creates a Notification or touches
 * delivery: scheduling and materialization are separate steps, and material-
 * ization happens only in the due-work processor.
 */

import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  buildReminderDedupeKey,
  type ReminderCancelReason,
} from "./notification-reminders.js";
import { notification_reminder_schedules } from "@education-template/database/schema";

export interface ReminderScheduleRequest {
  /** Tenant of the validated source entity (server-resolved, RLS anchor). */
  institutionId: string;
  reminderType: string;
  sourceKind: string;
  sourceId: string;
  /** Server-derived source time/version fingerprint (never client input). */
  fingerprint: string;
  /** Server-derived canonical instant (UTC) the reminder becomes due. */
  scheduledFor: Date;
}

export interface ScheduleReminderResult {
  id: string;
  /** True when this call INSERTED the row (false = converged on existing). */
  created: boolean;
  /** True when a pending schedule now exists for this source occurrence. */
  armed: boolean;
}

export interface RescheduleReminderResult {
  id: string | null;
  /** True when a pending row actually received the new instant. */
  updated: boolean;
}

export interface CancelRemindersRequest {
  sourceKind: string;
  sourceId: string;
  reason: ReminderCancelReason;
  /** Optional tenant guard — never widen a source mutation across tenants. */
  institutionId?: string;
  /** Server clock instant stamped on `cancelled_at`. */
  at: Date;
}

/**
 * Create (or refresh) the durable schedule for one source occurrence.
 *
 * The INSERT is attempted first with ON CONFLICT DO NOTHING so the common
 * path is one statement; the conflict path then refreshes a pending row or
 * re-arms a cancelled one, and never touches a materialized one.
 *
 * NOTE: these writes go through the drizzle QUERY BUILDER rather than raw
 * `db.execute(sql...)`. Raw `ON CONFLICT ... DO NOTHING RETURNING` loses its
 * returned rows once postgres-js has an open transaction (the RETURNING
 * result is silently empty even when the row WAS inserted), which would make
 * every insert look like a duplicate. The builder is unaffected and is the
 * idiom the delivery layer already uses for the same pattern.
 */
export async function scheduleReminder(
  db: DbExecutor,
  request: ReminderScheduleRequest,
): Promise<ScheduleReminderResult> {
  const dedupeKey = buildReminderDedupeKey(request);

  const inserted = await db
    .insert(notification_reminder_schedules)
    .values({
      institution_id: request.institutionId,
      reminder_type: request.reminderType,
      source_kind: request.sourceKind,
      source_id: request.sourceId,
      source_fingerprint: request.fingerprint,
      scheduled_for: request.scheduledFor,
      state: "scheduled",
      dedupe_key: dedupeKey,
    })
    .onConflictDoNothing({ target: notification_reminder_schedules.dedupe_key })
    .returning({ id: notification_reminder_schedules.id });
  if (inserted.length > 0) {
    return { id: inserted[0]!.id, created: true, armed: true };
  }

  // Existing row: refresh pending states, re-arm cancelled, never re-fire a
  // materialized reminder. `processing` rows are deliberately NOT touched —
  // an active claim keeps ownership and the policy's fingerprint revalidation
  // is what decides staleness while it runs.
  const refreshed = await db
    .update(notification_reminder_schedules)
    .set({
      state: "scheduled",
      scheduled_for: request.scheduledFor,
      source_fingerprint: request.fingerprint,
      cancelled_at: null,
      cancellation_reason: null,
      lease_token: null,
      lease_until: null,
      updated_at: new Date(),
    })
    .where(
      and(
        eq(notification_reminder_schedules.dedupe_key, dedupeKey),
        inArray(notification_reminder_schedules.state, ["scheduled", "cancelled"]),
      ),
    )
    .returning({
      id: notification_reminder_schedules.id,
      state: notification_reminder_schedules.state,
    });
  if (refreshed.length > 0) {
    return { id: refreshed[0]!.id, created: false, armed: true };
  }

  const existing = await db
    .select({
      id: notification_reminder_schedules.id,
      state: notification_reminder_schedules.state,
    })
    .from(notification_reminder_schedules)
    .where(eq(notification_reminder_schedules.dedupe_key, dedupeKey))
    .limit(1);
  const row = existing[0];
  if (!row) {
    // Only possible if the row was deleted concurrently (no code path does
    // that: cancellation is an UPDATE, the institution FK is RESTRICT).
    throw new Error("reminder schedule row vanished during schedule write");
  }
  return { id: row.id, created: false, armed: row.state === "processing" };
}

/**
 * Move a PENDING schedule to a new canonical instant (source date change).
 * A materialized or cancelled row is never silently re-armed here — declaring
 * the reminder again is `scheduleReminder`'s job.
 */
export async function rescheduleReminder(
  db: DbExecutor,
  request: ReminderScheduleRequest,
): Promise<RescheduleReminderResult> {
  const dedupeKey = buildReminderDedupeKey(request);

  const updated = await db
    .update(notification_reminder_schedules)
    .set({
      scheduled_for: request.scheduledFor,
      source_fingerprint: request.fingerprint,
      updated_at: new Date(),
    })
    .where(
      and(
        eq(notification_reminder_schedules.dedupe_key, dedupeKey),
        eq(notification_reminder_schedules.state, "scheduled"),
      ),
    )
    .returning({ id: notification_reminder_schedules.id });
  if (updated.length > 0) {
    return { id: updated[0]!.id, updated: true };
  }

  const existing = await db
    .select({ id: notification_reminder_schedules.id })
    .from(notification_reminder_schedules)
    .where(eq(notification_reminder_schedules.dedupe_key, dedupeKey))
    .limit(1);
  return { id: existing[0]?.id ?? null, updated: false };
}

/**
 * End every PENDING schedule of one source occurrence (single statement =>
 * atomic: readers see either the old row or the cancelled row, never a
 * half-cancelled one). Materialized rows are excluded: a reminder that already
 * produced its Notification stays materialized.
 */
export async function cancelRemindersForSource(
  db: DbExecutor,
  request: CancelRemindersRequest,
): Promise<number> {
  const cancelled = await db
    .update(notification_reminder_schedules)
    .set({
      state: "cancelled",
      cancelled_at: request.at,
      cancellation_reason: request.reason,
      lease_token: null,
      lease_until: null,
      updated_at: new Date(),
    })
    .where(
      and(
        eq(notification_reminder_schedules.source_kind, request.sourceKind),
        eq(notification_reminder_schedules.source_id, request.sourceId),
        inArray(notification_reminder_schedules.state, ["scheduled", "processing"]),
        request.institutionId
          ? eq(notification_reminder_schedules.institution_id, request.institutionId)
          : undefined,
      ),
    )
    .returning({ id: notification_reminder_schedules.id });
  return cancelled.length;
}
