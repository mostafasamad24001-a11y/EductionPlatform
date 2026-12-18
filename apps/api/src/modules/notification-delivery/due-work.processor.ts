/**
 * Prompt 6 — DUE-WORK PROCESSOR (the persisted scheduled-work entry point).
 *
 * `runOnce()` runs scheduled notification work ONCE and returns. It is
 * explicit and poll-free: the processor itself never owns a timer, cron, HTTP
 * route or external queue. The API runtime worker schedules bounded calls to
 * `runOnce()`; PostgreSQL remains authoritative, so work survives restarts
 * and is claimed by whichever running instance polls next.
 *
 * One run, in this order (each phase claims its rows with a lease first):
 *   1. UNCERTAIN — stale `in_progress` attempts (the crash window between
 *      reservation and result) get at most ONE idempotent reconciliation
 *      replay; anything unresolvable is parked as `uncertain`. Runs BEFORE
 *      retries so a stuck attempt can never be overtaken by a fresh send.
 *   2. RETRIES — intents whose `next_attempt_at` is due: claim (lease) ->
 *      re-validate the plan from CURRENT state -> attempt max(attempt)+1.
 *   3. REMINDERS — due schedules: claim (lease) -> policy revalidation AT DUE
 *      TIME -> materialize exactly ONE Notification / reschedule / cancel.
 *
 * `phases` may narrow a run to a subset of those (see DueWorkProcessorDeps);
 * production never does.
 *
 * Invariants:
 *  - CLOCK: every instant comes from the injected `now()` — server time in
 *    production, a frozen clock in tests. Claims, staleness checks, result
 *    timestamps and schedules all use that one value, so tests are exact and
 *    no drift can exist between two clocks.
 *  - CLAIMS: `FOR UPDATE SKIP LOCKED` + (lease_token, lease_until). Two
 *    concurrent runs partition the work; a run that dies leaves an expiring
 *    lease another run can take over. Claim predicates also exclude intents
 *    that already have an unresolved attempt, so sends can never stack.
 *  - ISOLATION: one item failing releases its lease and is counted; the rest
 *    of the batch continues.
 *  - SUMMARY: counts only (no bodies, no destinations, no provider payloads),
 *    safe to log or return.
 */

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { withRestrictedWorkerRole } from "../../lib/db/restricted-worker-context.js";
import {
  runPostCommitNotificationEffects,
  type NotificationCreateInput,
} from "../notification/notification.service.js";
import {
  findReminderPolicy,
  type ReminderPolicy,
  type ReminderScheduleSnapshot,
} from "../notification/notification-reminders.js";
import { RETRY_POLICY } from "./notification-retry-policy.js";
import {
  notificationDeliveryService,
  type NotificationDeliveryService,
  type ReconcileOutcome,
  type RetryProcessingOutcome,
} from "./notification-delivery.service.js";

/** Count-only result of one `runOnce()` — no notification content inside. */
export interface DueWorkSummary {
  /** The clock instant this run used (ISO) — nothing else from the clock. */
  now: string;
  uncertain: {
    /** Stale `in_progress` attempts claimed for reconciliation. */
    found: number;
    /** A definitive provider answer was recorded (any canonical outcome). */
    resolved: number;
    /** Parked as `uncertain`: no automatic attempt will run again. */
    parked: number;
    /** Nothing to do (already terminal, claim lost, already closed). */
    skipped: number;
    /** Per-item error contained by this run. */
    errored: number;
  };
  retries: {
    /** Due intents claimed with a lease. */
    claimed: number;
    succeeded: number;
    /** A next attempt was scheduled (attempt N+1 due in the future). */
    nextAttemptScheduled: number;
    /** Terminal permanent failure recorded. */
    permanent: number;
    /** Retry budget spent (max attempts reached). */
    exhausted: number;
    /** Plan no longer eligible: no send, no attempt, schedule cleared. */
    suppressed: number;
    /** Stale claim / missing / already handled elsewhere / attempt unresolved. */
    skipped: number;
    errored: number;
  };
  reminders: {
    /** Due schedules claimed with a lease. */
    claimed: number;
    /** Schedule reached `materialized` (one canonical Notification). */
    materialized: number;
    /** Schedule re-armed for a new instant at due time. */
    rescheduled: number;
    /** Schedule ended `cancelled` (source/policy/recipient no longer valid). */
    cancelled: number;
    /** Claim lost or row already changed concurrently. */
    skipped: number;
    errored: number;
  };
  /** Actually NEW notification rows this run created (dedupe excluded). */
  notificationsCreated: number;
}

export type DueWorkPhase = "uncertain" | "retries" | "reminders";

export interface DueWorkProcessorDeps {
  /** Database handle; the root executor owns the claim/result transactions. */
  db: DbExecutor;
  /**
   * Server clock. Production wiring passes `() => new Date()`; tests inject a
   * steppable clock so due times, lease expiry and staleness are exact.
   */
  now: () => Date;
  /** Delivery service used for retries + reconciliation (production default). */
  delivery?: NotificationDeliveryService;
  /**
   * Reminder policies for this run (defaults to the EMPTY production
   * registry — see notification-reminders.ts for the source audit).
   */
  reminderPolicies?: readonly ReminderPolicy[];
  /**
   * Phases to run in THIS invocation (default: all three, in the canonical
   * order documented in the header).
   *
   * Claims are global by design — one processor owns the due work of the whole
   * database, which is exactly what makes two concurrent runs partition work
   * instead of duplicating it. A subset is therefore only ever a deliberate
   * scope choice by the caller (production passes nothing and runs
   * everything); tests use it so a suite that exercises one phase cannot claim
   * and end work belonging to another suite sharing the same database.
   */
  phases?: readonly DueWorkPhase[];
  /** Max rows claimed per phase (default 25). */
  batchSize?: number;
  /** Claim lease and uncertainty threshold (default: canonical policy). */
  leaseMs?: number;
}

/** Row shape returned by the reminder claim. */
interface ClaimedReminder extends Record<string, unknown> {
  id: string;
  institution_id: string;
  reminder_type: string;
  source_kind: string;
  source_id: string;
  source_fingerprint: string;
  scheduled_for: Date;
}

type ReminderRunOutcome =
  | { kind: "materialized"; notificationCreated: boolean }
  | { kind: "cancelled" }
  | { kind: "rescheduled" }
  | { kind: "skipped" };

const DEFAULT_BATCH_SIZE = 25;

function emptySummary(now: Date): DueWorkSummary {
  return {
    now: now.toISOString(),
    uncertain: { found: 0, resolved: 0, parked: 0, skipped: 0, errored: 0 },
    retries: {
      claimed: 0,
      succeeded: 0,
      nextAttemptScheduled: 0,
      permanent: 0,
      exhausted: 0,
      suppressed: 0,
      skipped: 0,
      errored: 0,
    },
    reminders: {
      claimed: 0,
      materialized: 0,
      rescheduled: 0,
      cancelled: 0,
      skipped: 0,
      errored: 0,
    },
    notificationsCreated: 0,
  };
}

export function createDueWorkProcessor(deps: DueWorkProcessorDeps) {
  const db = deps.db;
  const delivery = deps.delivery ?? notificationDeliveryService;
  const policies = deps.reminderPolicies;
  const batchSize = deps.batchSize ?? DEFAULT_BATCH_SIZE;
  const leaseMs = deps.leaseMs ?? RETRY_POLICY.claimLeaseMs;
  const phases = new Set<DueWorkPhase>(
    deps.phases ?? ["uncertain", "retries", "reminders"],
  );

  // -------------------------------------------------------------------------
  // Claims — single statements: the SELECT locks, the UPDATE stamps the lease
  // -------------------------------------------------------------------------

  /**
   * Uncertain first: intents that still look "work in flight" but whose
   * attempt has been `in_progress` longer than the lease, with no live claim.
   * The claim itself excludes anything another worker currently owns.
   */
  async function claimStaleIntents(
    now: Date,
    leaseUntil: Date,
    token: string,
  ): Promise<string[]> {
    // Raw `sql` params are passed to postgres-js directly, which cannot
    // serialize a JS `Date`; instants are therefore bound as ISO strings and
    // cast by PostgreSQL. The claim still compares against the injected clock.
    const staleBefore = new Date(now.getTime() - leaseMs);
    const nowIso = now.toISOString();
    const leaseUntilIso = leaseUntil.toISOString();
    const rows = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT "id" FROM "app_security"."due_work_claim_stale_intents"(
          ${nowIso}::timestamptz, ${leaseUntilIso}::timestamptz,
          ${token}::uuid, ${staleBefore.toISOString()}::timestamptz,
          ${batchSize}::integer
        )
      `),
    );
    return rows.map((row) => row.id);
  }

  /** Due retryable intents, excluding any intent with an unresolved attempt. */
  async function claimDueRetries(
    now: Date,
    leaseUntil: Date,
    token: string,
  ): Promise<string[]> {
    const nowIso = now.toISOString();
    const leaseUntilIso = leaseUntil.toISOString();
    const rows = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT "id" FROM "app_security"."due_work_claim_retries"(
          ${nowIso}::timestamptz, ${leaseUntilIso}::timestamptz,
          ${token}::uuid, ${batchSize}::integer
        )
      `),
    );
    return rows.map((row) => row.id);
  }

  /**
   * Due reminder schedules. `processing` rows are only re-claimed once their
   * lease expired — a crashed run's work is always safe to redo, because
   * materialization commits the Notification and the state flip together.
   */
  async function claimDueReminders(
    now: Date,
    leaseUntil: Date,
    token: string,
  ): Promise<ClaimedReminder[]> {
    const nowIso = now.toISOString();
    const leaseUntilIso = leaseUntil.toISOString();
    return withRestrictedWorkerRole(db, (tx) =>
      tx.execute<ClaimedReminder>(sql`
        SELECT * FROM "app_security"."due_work_claim_reminders"(
          ${nowIso}::timestamptz, ${leaseUntilIso}::timestamptz,
          ${token}::uuid, ${batchSize}::integer
        )
      `),
    );
  }

  /**
   * Release a claim after a contained per-item error: state/status are left
   * exactly as they were, so the work is retried by a later run (or after
   * lease expiry) instead of being stuck.
   */
  async function releaseIntentLease(id: string, token: string): Promise<void> {
    await withRestrictedWorkerRole(db, (tx) =>
      tx.execute(sql`
        SELECT "app_security"."due_work_release_intent"(
          ${id}::uuid, ${token}::uuid
        )
      `),
    );
  }

  async function releaseReminderLease(
    id: string,
    token: string,
  ): Promise<void> {
    await withRestrictedWorkerRole(db, (tx) =>
      tx.execute(sql`
        SELECT "app_security"."due_work_release_reminder"(
          ${id}::uuid, ${token}::uuid
        )
      `),
    );
  }

  // -------------------------------------------------------------------------
  // Reminder processing (due-time revalidation -> materialize / cancel / move)
  // -------------------------------------------------------------------------

  async function finalizeCancelled(
    row: ClaimedReminder,
    reason: string,
    at: Date,
    token: string,
  ): Promise<boolean> {
    const result = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ changed: boolean }>(sql`
        SELECT "app_security"."due_work_cancel_reminder"(
          ${row.id}::uuid, ${reason}, ${at.toISOString()}::timestamptz,
          ${token}::uuid
        ) AS "changed"
      `),
    );
    return result[0]?.changed === true;
  }

  async function finalizeRescheduled(
    row: ClaimedReminder,
    scheduledFor: Date,
    fingerprint: string,
    at: Date,
    token: string,
  ): Promise<boolean> {
    const result = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ changed: boolean }>(sql`
        SELECT "app_security"."due_work_reschedule_reminder"(
          ${row.id}::uuid, ${scheduledFor.toISOString()}::timestamptz,
          ${fingerprint}, ${at.toISOString()}::timestamptz, ${token}::uuid
        ) AS "changed"
      `),
    );
    return result[0]?.changed === true;
  }

  async function processReminder(
    row: ClaimedReminder,
    at: Date,
    token: string,
  ): Promise<ReminderRunOutcome> {
    const policy = findReminderPolicy(row.reminder_type, policies);
    // Unknown type (production registry is empty) or a policy that does not
    // own this source kind: end the schedule without ever firing it.
    if (!policy || policy.sourceKind !== row.source_kind) {
      const cancelled = await finalizeCancelled(row, "policy_suppressed", at, token);
      return cancelled ? { kind: "cancelled" } : { kind: "skipped" };
    }

    const snapshot: ReminderScheduleSnapshot = {
      id: row.id,
      institutionId: row.institution_id,
      reminderType: row.reminder_type,
      sourceKind: row.source_kind,
      sourceId: row.source_id,
      sourceFingerprint: row.source_fingerprint,
      scheduledFor: row.scheduled_for,
    };

    const decision = await policy.revalidate(db, snapshot);

    if (decision.action === "cancel") {
      const cancelled = await finalizeCancelled(row, decision.reason, at, token);
      return cancelled ? { kind: "cancelled" } : { kind: "skipped" };
    }

    if (decision.action === "reschedule") {
      const moved = await finalizeRescheduled(
        row,
        decision.scheduledFor,
        decision.fingerprint,
        at,
        token,
      );
      return moved ? { kind: "rescheduled" } : { kind: "skipped" };
    }

    const payload = decision.notification;
    if (payload.recipientMembershipIds.length === 0) {
      // No eligible recipient at due time: nothing to say, never a failure.
      const cancelled = await finalizeCancelled(row, "recipient_ineligible", at, token);
      return cancelled ? { kind: "cancelled" } : { kind: "skipped" };
    }

    const input: NotificationCreateInput = {
      institutionId: row.institution_id,
      recipientMembershipIds: [...payload.recipientMembershipIds],
      eventType: payload.eventType,
      title: payload.title,
      body: payload.body,
      targetPath: payload.targetPath,
      actorMembershipId: null,
      // Provenance = the real source entity; the reminder's own identity is
      // its event type, so a reminder never collides with the immediate
      // source event's notification.
      sourceEntityType: row.source_kind,
      sourceEntityId: row.source_id,
    };

    // ONE restricted-role transaction: re-check ownership under a row lock,
    // write the Notification and recipients, then flip the schedule to
    // `materialized`. A concurrent cancel either wins before (guard fails ->
    // no write) or cannot apply after (row no longer pending) — never a
    // half-state. A crash rolls both back together, and the unique
    // (source, event_type) constraint remains the second line of defence.
    const materialized = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ outcome: string; notification_id: string | null }>(sql`
        SELECT * FROM "app_security"."due_work_materialize_reminder"(
          ${row.id}::uuid, ${token}::uuid, ${input.institutionId}::uuid,
          ${sql`ARRAY[${sql.join(
            input.recipientMembershipIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )}]::uuid[]`},
          ${input.eventType}, ${input.title}, ${input.body},
          ${input.targetPath},
          ${input.actorMembershipId}::uuid,
          ${input.sourceEntityType}, ${input.sourceEntityId}::uuid,
          ${at.toISOString()}::timestamptz
        )
      `),
    );
    const outcome = materialized[0];
    if (outcome?.outcome !== "materialized") return { kind: "skipped" };

    // Post-commit only: realtime hint + restricted delivery orchestration for
    // the new Notification (a reminder never invokes a provider itself).
    if (outcome.notification_id !== null) {
      runPostCommitNotificationEffects(outcome.notification_id, input, true);
      return { kind: "materialized", notificationCreated: true };
    }
    return { kind: "materialized", notificationCreated: false };
  }

  // -------------------------------------------------------------------------
  // One run
  // -------------------------------------------------------------------------

  function countUncertain(summary: DueWorkSummary, outcome: ReconcileOutcome): void {
    switch (outcome) {
      case "succeeded":
      case "retry_scheduled":
      case "permanently_failed":
      case "exhausted":
        summary.uncertain.resolved += 1;
        break;
      case "parked_uncertain":
        summary.uncertain.parked += 1;
        break;
      default:
        summary.uncertain.skipped += 1;
    }
  }

  function countRetry(summary: DueWorkSummary, outcome: RetryProcessingOutcome): void {
    switch (outcome) {
      case "succeeded":
        summary.retries.succeeded += 1;
        break;
      case "retry_scheduled":
        summary.retries.nextAttemptScheduled += 1;
        break;
      case "permanently_failed":
        summary.retries.permanent += 1;
        break;
      case "exhausted":
        summary.retries.exhausted += 1;
        break;
      case "suppressed":
        summary.retries.suppressed += 1;
        break;
      default:
        // missing / not_due / stale / already_reserved / in_progress_present
        summary.retries.skipped += 1;
    }
  }

  /**
   * Lease end for this run, derived from BOTH clocks.
   *
   * `lease_until` is compared in SQL against the INJECTED clock (that is what
   * keeps claims exact under a frozen test clock), so it cannot simply be
   * wall-clock time. But deriving it only from `now` makes it born expired
   * whenever `now` is at or behind real time, and a re-claimed `processing`
   * row would then be claimable again by every later run: an unbounded
   * re-drive that redoes work the lease exists to protect. Taking the later
   * of the two keeps the injected clock authoritative for due-ness while
   * guaranteeing the lease actually expires.
   */
  function leaseEndFor(now: Date): Date {
    return new Date(Math.max(now.getTime() + leaseMs, Date.now() + leaseMs));
  }

  return {
    /**
     * Run every due-work phase once. Never called automatically anywhere in
     * this repository — callers decide when (tests drive it with a frozen
     * clock; a future wiring prompt may call it explicitly).
     */
    async runOnce(): Promise<DueWorkSummary> {
      const now = deps.now();
      const summary = emptySummary(now);
      const leaseUntil = leaseEndFor(now);
      const token = randomUUID();

      // Phase 1 — uncertainty resolves before anything new is attempted.
      if (phases.has("uncertain")) {
        const staleIds = await claimStaleIntents(now, leaseUntil, token);
        summary.uncertain.found = staleIds.length;
        for (const intentId of staleIds) {
          try {
            countUncertain(
              summary,
              await delivery.reconcileAttempt(db, intentId, now, token),
            );
          } catch {
            summary.uncertain.errored += 1;
            await releaseIntentLease(intentId, token);
          }
        }
      }

      // Phase 2 — scheduled retries.
      if (phases.has("retries")) {
        const dueIds = await claimDueRetries(now, leaseUntil, token);
        summary.retries.claimed = dueIds.length;
        for (const intentId of dueIds) {
          try {
            countRetry(
              summary,
              await delivery.processDueRetry(db, intentId, now, token),
            );
          } catch {
            summary.retries.errored += 1;
            await releaseIntentLease(intentId, token);
          }
        }
      }

      // Phase 3 — due reminders.
      if (phases.has("reminders")) {
        const reminders = await claimDueReminders(now, leaseUntil, token);
        summary.reminders.claimed = reminders.length;
        for (const row of reminders) {
          try {
            const outcome = await processReminder(row, now, token);
            switch (outcome.kind) {
              case "materialized":
                summary.reminders.materialized += 1;
                if (outcome.notificationCreated) summary.notificationsCreated += 1;
                break;
              case "cancelled":
                summary.reminders.cancelled += 1;
                break;
              case "rescheduled":
                summary.reminders.rescheduled += 1;
                break;
              default:
                summary.reminders.skipped += 1;
            }
          } catch {
            summary.reminders.errored += 1;
            await releaseReminderLease(row.id, token);
          }
        }
      }

      return summary;
    },
  };
}

export type DueWorkProcessor = ReturnType<typeof createDueWorkProcessor>;
