/**
 * Notification delivery orchestration (LOCAL-FIRST) — Prompt 5 base + Prompt 6
 * retry / reconciliation.
 *
 * Flow (absolute layer separation — each layer has ONE job):
 *   domain event -> notification row (in-app, Prompt 4 / V1 producers)
 *   -> delivery PLAN (registry policy + preferences — which channels)
 *   -> delivery INTENT row  (one per (notification, channel), DB-enforced)
 *   -> delivery ATTEMPT row (one provider invocation, reserved BEFORE send)
 *   -> normalized PROVIDER RESULT (succeeded | failed + retryable flag)
 *   -> canonical RETRY DECISION (Prompt 6: schedule | terminal | exhausted)
 *
 * Rules enforced here:
 *  - IN_APP is never orchestrated: the committed notification row IS the
 *    in-app materialization.
 *  - Preference suppression and missing destinations produce NO intent —
 *    they are NOT delivery failures and never carry an error code.
 *  - provider temporary vs permanent failures stay distinguishable
 *    (failed_retryable vs failed_permanent) — Prompt 6 classifies from the
 *    recorded error code (with the recorded flag as fallback).
 *  - Prompt 6: attempt #1 comes from orchestration, attempts #2..#3 ONLY from
 *    `processDueRetry` (DB-backed schedule, claimed with a lease). The whole
 *    retry rule lives in notification-retry-policy.ts — no local rules here.
 *  - Idempotency is DB-backed: unique (notification_id, channel) intents and
 *    unique (intent_id, attempt_number) attempts make sequential, concurrent
 *    and lost-response re-orchestration collapse onto one send unit; the
 *    provider idempotency key is `intent:attempt` and a reconciliation replay
 *    REUSES it, so one attempt can never be counted as two sends.
 *  - A crash between reservation and result leaves attempt status
 *    'in_progress' (recognizable uncertain state); `reconcileAttempt` runs at
 *    most ONE idempotent replay, and otherwise parks the intent as `uncertain`
 *    — no blind resend, ever.
 *  - Domain event creation is NEVER rolled back or failed by delivery: this
 *    service only ever observes already-committed notifications.
 */

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  application_users,
  institution_memberships,
  notification_delivery_attempts,
  notification_delivery_intents,
  notification_recipients,
  notifications,
} from "@education-template/database/schema";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { NotificationNotFoundError } from "../notification/notification-errors.js";
import { getAllowedChannels } from "../notification/notification-registry.js";
import {
  notificationPreferencesService,
  type NotificationPreferencesService,
} from "../notification/preferences.service.js";
import { withRestrictedWorkerRole } from "../../lib/db/restricted-worker-context.js";
import { getProvider } from "./notification-delivery.providers.js";
import { decideRetry } from "./notification-retry-policy.js";
import type {
  DeliveryAttemptDto,
  DeliveryAttemptStatus,
  DeliveryChannelSnapshot,
  DeliveryIntentStatus,
  DeliveryRequest,
  DeliverySnapshot,
  ExternalChannel,
  ProviderOutcome,
  SuppressionReason,
} from "./notification-delivery.types.js";

/** Deterministic channel order (email first) — same order every run. */
const EXTERNAL_CHANNELS = ["email", "sms"] as const satisfies readonly ExternalChannel[];

interface LoadedNotification {
  id: string;
  eventType: string;
  title: string;
  body: string;
}

interface RecipientDestination {
  membershipId: string;
  /** Canonical V1 email (application_users.email, NOT NULL). */
  email: string;
  /** Canonical V1 phone (application_users.phone, nullable — never invented). */
  phone: string | null;
}

interface ChannelPlan {
  eligible: boolean;
  reason: SuppressionReason | null;
  destinations: string[];
}

export interface NotificationDeliveryDeps {
  loadNotification: (
    db: DbExecutor,
    notificationId: string,
    institutionId?: string,
  ) => Promise<LoadedNotification | null>;
  loadDestinations: (
    db: DbExecutor,
    notificationId: string,
    institutionId?: string,
  ) => Promise<RecipientDestination[]>;
  preferences: Pick<NotificationPreferencesService, "resolve">;
}

/**
 * Optional caller scope. When provided, every load is constrained to that
 * institution — a notification from another tenant is simply "not found"
 * (404), never leaked or orchestrated. Defence in depth alongside RLS.
 */
export interface DeliveryScope {
  institutionId?: string;
  /**
   * Set only by the scheduled worker's post-commit effect. Worker executions
   * have no request transaction, so every database access goes through fixed
   * restricted-role functions instead of direct tenant-table queries.
   */
  worker?: boolean;
}

// ---------------------------------------------------------------------------
// Default (production) dependencies
// ---------------------------------------------------------------------------

async function defaultLoadNotification(
  db: DbExecutor,
  notificationId: string,
  institutionId?: string,
): Promise<LoadedNotification | null> {
  const rows = await db
    .select({
      id: notifications.id,
      eventType: notifications.event_type,
      title: notifications.title,
      body: notifications.body,
    })
    .from(notifications)
    .where(
      institutionId
        ? and(
            eq(notifications.id, notificationId),
            eq(notifications.institution_id, institutionId),
          )
        : eq(notifications.id, notificationId),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function defaultLoadDestinations(
  db: DbExecutor,
  notificationId: string,
  institutionId?: string,
): Promise<RecipientDestination[]> {
  // Server-resolved recipients/destinations — client input is never trusted
  // here (no public delivery API exists at all).
  const rows = await db
    .select({
      membershipId: notification_recipients.membership_id,
      email: application_users.email,
      phone: application_users.phone,
    })
    .from(notification_recipients)
    .innerJoin(
      institution_memberships,
      eq(institution_memberships.id, notification_recipients.membership_id),
    )
    .innerJoin(application_users, eq(application_users.id, institution_memberships.user_id))
    .where(
      institutionId
        ? and(
            eq(notification_recipients.notification_id, notificationId),
            eq(notification_recipients.institution_id, institutionId),
          )
        : eq(notification_recipients.notification_id, notificationId),
    )
    .orderBy(asc(notification_recipients.membership_id));
  return rows.map((row) => ({
    membershipId: row.membershipId,
    email: row.email,
    phone: row.phone,
  }));
}

// ---------------------------------------------------------------------------
// Restricted worker database boundary
// ---------------------------------------------------------------------------

interface WorkerNotificationRow extends Record<string, unknown> {
  id: string;
  event_type: string;
  title: string;
  body: string;
}

interface WorkerRecipientRow extends Record<string, unknown> {
  membership_id: string;
  email: string;
  phone: string | null;
}

interface WorkerIntentRow extends Record<string, unknown> {
  id: string;
  status: string;
  prior_attempt: boolean;
}

interface WorkerSnapshotRow extends Record<string, unknown> {
  channel: string;
  planned: boolean;
  intent_status: string | null;
  next_attempt_at: Date | null;
  last_error_code: string | null;
  attempt_count: number;
  last_attempt_at: Date | null;
}

interface WorkerReservationRow extends Record<string, unknown> {
  outcome: string;
  attempt_id: string | null;
  reserved_number: number | null;
}

async function workerLoadNotification(
  db: DbExecutor,
  notificationId: string,
  institutionId: string | undefined,
): Promise<LoadedNotification | null> {
  const rows = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<WorkerNotificationRow>(sql`
      SELECT * FROM "app_security"."due_work_notification"(
        ${notificationId}::uuid, ${institutionId ?? null}::uuid
      )
    `),
  );
  const row = rows[0];
  return row
    ? {
        id: row.id,
        eventType: row.event_type,
        title: row.title,
        body: row.body,
      }
    : null;
}

async function workerLoadDestinations(
  db: DbExecutor,
  notificationId: string,
  institutionId: string | undefined,
): Promise<RecipientDestination[]> {
  const rows = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<WorkerRecipientRow>(sql`
      SELECT * FROM "app_security"."due_work_recipients"(
        ${notificationId}::uuid, ${institutionId ?? null}::uuid
      )
    `),
  );
  return rows.map((row) => ({
    membershipId: row.membership_id,
    email: row.email,
    phone: row.phone,
  }));
}

async function workerEnsureIntent(
  db: DbExecutor,
  notificationId: string,
  channel: ExternalChannel,
  institutionId: string | undefined,
): Promise<WorkerIntentRow | null> {
  const rows = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<WorkerIntentRow>(sql`
      SELECT * FROM "app_security"."due_work_ensure_intent"(
        ${notificationId}::uuid, ${channel}, ${institutionId ?? null}::uuid
      )
    `),
  );
  return rows[0] ?? null;
}

async function workerDeliverySnapshot(
  db: DbExecutor,
  notificationId: string,
  institutionId: string | undefined,
): Promise<WorkerSnapshotRow[]> {
  return withRestrictedWorkerRole(db, (tx) =>
    tx.execute<WorkerSnapshotRow>(sql`
      SELECT * FROM "app_security"."due_work_delivery_snapshot"(
        ${notificationId}::uuid, ${institutionId ?? null}::uuid
      )
    `),
  );
}

async function workerReserveInitialAttempt(
  db: DbExecutor,
  intentId: string,
  providerName: string,
  at: Date,
): Promise<WorkerReservationRow | null> {
  const rows = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<WorkerReservationRow>(sql`
      SELECT * FROM "app_security"."due_work_reserve_initial_attempt"(
        ${intentId}::uuid, ${providerName}, ${at.toISOString()}::timestamptz
      )
    `),
  );
  return rows[0] ?? null;
}

async function workerRecordInitialResult(
  db: DbExecutor,
  input: {
    intentId: string;
    attemptId: string;
    at: Date;
    outcome: ProviderOutcome;
  },
): Promise<AttemptOutcomeKind> {
  const decision =
    input.outcome.status === "failed"
      ? decideRetry({
          failedAttemptNumber: 1,
          errorCode: input.outcome.errorCode,
          recordedRetryable: input.outcome.retryable,
          retryAfterMs: input.outcome.retryAfterMs,
        })
      : null;
  const rows = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<{ outcome: AttemptOutcomeKind }>(sql`
      SELECT "app_security"."due_work_record_initial_result"(
        ${input.intentId}::uuid, ${input.attemptId}::uuid,
        ${input.at.toISOString()}::timestamptz, ${input.outcome.status},
        ${input.outcome.status === "succeeded" ? input.outcome.providerMessageId ?? null : null},
        ${input.outcome.status === "failed" ? input.outcome.errorCode : null},
        ${input.outcome.status === "failed" ? input.outcome.retryable : null},
        ${decision?.delayMs ?? 0}::integer
      ) AS "outcome"
    `),
  );
  return rows[0]?.outcome ?? "already_reserved";
}

// ---------------------------------------------------------------------------
// Plan evaluation (pure — decides intent ABSENCE, never failure)
// ---------------------------------------------------------------------------

function evaluateChannel(
  eventType: string,
  channel: ExternalChannel,
  recipients: RecipientDestination[],
  preferences: Pick<NotificationPreferencesService, "resolve">,
): ChannelPlan {
  // 1. Policy: type does not allow this channel at all.
  const allowed: readonly string[] = getAllowedChannels(eventType);
  if (!allowed.includes(channel)) {
    return { eligible: false, reason: "policy", destinations: [] };
  }

  let preferenceEnabled = 0;
  const destinations: string[] = [];
  for (const recipient of recipients) {
    const plan = preferences.resolve(eventType, recipient.membershipId);
    if (plan.channels[channel] !== true) continue; // suppressed by preference
    preferenceEnabled += 1;
    const destination = channel === "email" ? recipient.email : recipient.phone;
    if (!destination) continue; // missing destination — never invented
    destinations.push(destination);
  }

  if (destinations.length > 0) {
    return { eligible: true, reason: null, destinations };
  }
  if (preferenceEnabled > 0) {
    // Preference allowed it, but no canonical address exists.
    return { eligible: false, reason: "destination", destinations: [] };
  }
  if (recipients.length > 0) {
    return { eligible: false, reason: "preference", destinations: [] };
  }
  return { eligible: false, reason: "destination", destinations: [] };
}

// ---------------------------------------------------------------------------
// Prompt 6 — atomic attempt + retry bookkeeping
// ---------------------------------------------------------------------------

/**
 * How one provider invocation ended. Purely for the CALLER's counting — the
 * durable truth is always the attempt row + the intent row.
 */
export type AttemptOutcomeKind =
  | "succeeded"
  | "retry_scheduled"
  | "permanently_failed"
  | "exhausted"
  /** Attempt number already reserved: nothing was sent, nothing changed. */
  | "already_reserved";

/**
 * Run `work` in one transaction when the executor owns one, inline otherwise
 * (the executor may already BE a caller transaction). Drizzle's executor
 * union hides `.transaction`, hence the structural narrowing; both branches
 * of the union do support it (root => real transaction, transaction =>
 * savepoint), so nested callers still get atomicity without an error.
 */
export async function runAtomically<T>(
  db: DbExecutor,
  work: (tx: DbExecutor) => Promise<T>,
): Promise<T> {
  const candidate = db as unknown as {
    transaction?: <R>(callback: (inner: DbExecutor) => Promise<R>) => Promise<R>;
  };
  if (typeof candidate.transaction === "function") {
    return candidate.transaction(work);
  }
  return work(db);
}

interface ProviderResultRecord {
  intentId: string;
  attemptId: string;
  attemptNumber: number;
  /** Server clock instant the provider answered (caller-provided, testable). */
  at: Date;
  outcome: ProviderOutcome;
}

/**
 * Close attempt #N AND apply the canonical retry decision to its intent in
 * ONE transaction.
 *
 * Why one transaction: a crash between the two writes must be impossible to
 * observe. Marking an attempt failed while the intent keeps its old schedule
 * would silently LOSE the retry; closing the attempt without touching the
 * intent would leave due work that never runs. Both roll back together, so
 * the intent is either still awaiting the old schedule or carries the new one.
 */
async function recordProviderResult(
  db: DbExecutor,
  record: ProviderResultRecord,
): Promise<AttemptOutcomeKind> {
  return runAtomically(db, async (tx) => {
    const completedAt = record.at;

    if (record.outcome.status === "succeeded") {
      await tx
        .update(notification_delivery_attempts)
        .set({
          status: "succeeded",
          provider_message_id: record.outcome.providerMessageId ?? null,
          completed_at: completedAt,
        })
        .where(eq(notification_delivery_attempts.id, record.attemptId));
      await tx
        .update(notification_delivery_intents)
        .set({
          status: "succeeded",
          last_error_code: null,
          next_attempt_at: null,
          lease_token: null,
          lease_until: null,
          updated_at: completedAt,
        })
        .where(eq(notification_delivery_intents.id, record.intentId));
      return "succeeded";
    }

    const outcome = record.outcome;
    const decision = decideRetry({
      failedAttemptNumber: record.attemptNumber,
      errorCode: outcome.errorCode,
      recordedRetryable: outcome.retryable,
      retryAfterMs: outcome.retryAfterMs,
    });

    await tx
      .update(notification_delivery_attempts)
      .set({
        status: "failed",
        error_code: outcome.errorCode,
        retryable: outcome.retryable,
        completed_at: completedAt,
      })
      .where(eq(notification_delivery_attempts.id, record.attemptId));

    if (decision.action === "schedule") {
      await tx
        .update(notification_delivery_intents)
        .set({
          status: "failed_retryable",
          last_error_code: outcome.errorCode,
          next_attempt_at: new Date(completedAt.getTime() + decision.delayMs),
          lease_token: null,
          lease_until: null,
          updated_at: completedAt,
        })
        .where(eq(notification_delivery_intents.id, record.intentId));
      return "retry_scheduled";
    }

    const terminalStatus = decision.action === "exhausted" ? "exhausted" : "failed_permanent";
    await tx
      .update(notification_delivery_intents)
      .set({
        status: terminalStatus,
        last_error_code: outcome.errorCode,
        next_attempt_at: null,
        lease_token: null,
        lease_until: null,
        updated_at: completedAt,
      })
      .where(eq(notification_delivery_intents.id, record.intentId));
    return terminalStatus === "exhausted" ? "exhausted" : "permanently_failed";
  });
}

/** Result of processing one claimed due retry (counting only). */
export type RetryProcessingOutcome =
  | AttemptOutcomeKind
  /** Intent row no longer exists (defensive: guarded by the claim). */
  | "missing"
  /** Schedule/status moved on while we held the claim — nothing was sent. */
  | "not_due"
  /** Claim released or stolen — nothing was sent. */
  | "stale"
  /** Plan not eligible anymore: no send, no attempt, schedule cleared. */
  | "suppressed"
  /** An attempt is still unresolved: reconciliation owns it, not a new send. */
  | "in_progress_present";

/** Result of reconciling one stale `in_progress` attempt (counting only). */
export type ReconcileOutcome =
  | AttemptOutcomeKind
  | "missing"
  /** Intent already reached a terminal state — nothing to do. */
  | "already_terminal"
  /** Claim/replay reservation lost to another worker — nothing was sent. */
  | "stale"
  /** No `in_progress` attempt remains (already closed elsewhere). */
  | "nothing_to_reconcile"
  /**
   * The outcome cannot be resolved automatically (no provider, plan no longer
   * eligible, or the one idempotent replay also went unanswered). The intent
   * becomes `uncertain`: NO automatic attempt runs again.
   */
  | "parked_uncertain";

/**
 * Terminal parking: status `uncertain`, schedule cleared, lease released.
 * The UPDATE is guarded by the lease token so only the worker that owns the
 * claim can park it.
 */
async function parkUncertain(
  db: DbExecutor,
  intentId: string,
  at: Date,
  leaseToken: string,
): Promise<void> {
  await withRestrictedWorkerRole(db, (tx) =>
    tx.execute(sql`
      SELECT "app_security"."due_work_park_uncertain"(
        ${intentId}::uuid, ${at.toISOString()}::timestamptz,
        ${leaseToken}::uuid
      )
    `),
  );
}

interface WorkerDeliveryRow extends Record<string, unknown> {
  intent_id: string;
  notification_id: string;
  channel: string;
  intent_status: string;
  next_attempt_at: Date | null;
  lease_token: string | null;
  event_type: string | null;
  title: string | null;
  body: string | null;
  membership_id: string | null;
  email: string | null;
  phone: string | null;
  has_in_progress_attempt: boolean;
  max_attempt_number: number;
}

interface WorkerDeliverySnapshot {
  intent: {
    id: string;
    notification_id: string;
    channel: string;
    status: string;
    next_attempt_at: Date | null;
    lease_token: string | null;
  };
  notification: LoadedNotification | null;
  recipients: RecipientDestination[];
  hasInProgressAttempt: boolean;
  maxAttemptNumber: number;
}

async function loadWorkerDeliverySnapshot(
  db: DbExecutor,
  intentId: string,
  leaseToken: string,
): Promise<WorkerDeliverySnapshot | null> {
  const rows = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<WorkerDeliveryRow>(sql`
      SELECT * FROM "app_security"."due_work_retry_snapshot"(
        ${intentId}::uuid, ${leaseToken}::uuid
      )
    `),
  );
  const first = rows[0];
  if (!first) return null;
  const hasLease = first.lease_token === leaseToken;
  return {
    intent: {
      id: first.intent_id,
      notification_id: first.notification_id,
      channel: first.channel,
      status: first.intent_status,
      next_attempt_at: first.next_attempt_at,
      lease_token: first.lease_token,
    },
    notification:
      hasLease && first.event_type !== null && first.title !== null && first.body !== null
        ? {
            id: first.notification_id,
            eventType: first.event_type,
            title: first.title,
            body: first.body,
          }
        : null,
    recipients: rows.flatMap((row) =>
      row.membership_id === null || row.email === null
        ? []
        : [{
            membershipId: row.membership_id,
            email: row.email,
            phone: row.phone,
          }],
    ),
    hasInProgressAttempt: first.has_in_progress_attempt,
    maxAttemptNumber: first.max_attempt_number,
  };
}

async function attemptClaimedDelivery(
  db: DbExecutor,
  input: {
    intentId: string;
    notificationId: string;
    channel: ExternalChannel;
    leaseToken: string;
    destinations: string[];
    content: { title: string; body: string };
    at: Date;
  },
): Promise<RetryProcessingOutcome> {
  const provider = getProvider(input.channel);
  const providerName = provider?.name ?? "unconfigured";
  const reservations = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<{
      outcome: string;
      attempt_id: string | null;
      reserved_number: number | null;
    }>(sql`
      SELECT * FROM "app_security"."due_work_reserve_retry_attempt"(
        ${input.intentId}::uuid, ${input.leaseToken}::uuid,
        ${providerName}, ${input.at.toISOString()}::timestamptz
      )
    `),
  );
  const reservation = reservations[0];
  if (!reservation || reservation.outcome !== "reserved" || !reservation.attempt_id || !reservation.reserved_number) {
    return (reservation?.outcome ?? "stale") as RetryProcessingOutcome;
  }

  const outcome: ProviderOutcome = provider
    ? await provider.send({
        notificationId: input.notificationId,
        channel: input.channel,
        destinations: input.destinations,
        content: input.content,
        idempotencyKey: `${input.intentId}:${reservation.reserved_number}`,
      }).catch(() => ({
        status: "failed" as const,
        errorCode: "unknown_provider_failure",
        retryable: true,
      }))
    : {
        status: "failed",
        errorCode: "provider_unavailable",
        retryable: true,
      };
  return persistClaimedProviderResult(db, {
    intentId: input.intentId,
    attemptId: reservation.attempt_id,
    attemptNumber: reservation.reserved_number,
    leaseToken: input.leaseToken,
    at: input.at,
    outcome,
  });
}

async function persistClaimedProviderResult(
  db: DbExecutor,
  input: {
    intentId: string;
    attemptId: string;
    attemptNumber: number;
    leaseToken: string;
    at: Date;
    outcome: ProviderOutcome;
  },
): Promise<AttemptOutcomeKind> {
  const decision =
    input.outcome.status === "failed"
      ? decideRetry({
          failedAttemptNumber: input.attemptNumber,
          errorCode: input.outcome.errorCode,
          recordedRetryable: input.outcome.retryable,
          retryAfterMs: input.outcome.retryAfterMs,
        })
      : null;
  const results = await withRestrictedWorkerRole(db, (tx) =>
    tx.execute<{ outcome: AttemptOutcomeKind }>(sql`
      SELECT "app_security"."due_work_record_provider_result"(
        ${input.intentId}::uuid, ${input.attemptId}::uuid,
        ${input.leaseToken}::uuid, ${input.at.toISOString()}::timestamptz,
        ${input.outcome.status}, ${input.outcome.status === "succeeded" ? input.outcome.providerMessageId ?? null : null},
        ${input.outcome.status === "failed" ? input.outcome.errorCode : null},
        ${input.outcome.status === "failed" ? input.outcome.retryable : null},
        ${decision?.delayMs ?? 0}::integer
      ) AS "outcome"
    `),
  );
  return results[0]?.outcome ?? "already_reserved";
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export function createNotificationDeliveryService(deps: NotificationDeliveryDeps) {
  /**
   * Run ONE provider invocation for attempt #N of this intent:
   *   reserve attempt row (unique (intent, attempt) => duplicate is a no-op)
   *   -> invoke provider with idempotency key `intent:attempt`
   *   -> close the attempt + apply the canonical retry decision atomically.
   *
   * Prompt 6: `attemptNumber` is always SERVER-derived (1 for a fresh
   * notification, max(attempt_number)+1 for a scheduled retry) and is never
   * accepted from a client — there is no public delivery/retry route at all.
   */
  async function attemptDelivery(
    db: DbExecutor,
    intent: NotificationDeliveryIntentRow,
    destinations: string[],
    content: { title: string; body: string },
    attemptNumber: number,
    at: Date = new Date(),
    worker = false,
  ): Promise<AttemptOutcomeKind> {
    // Invariant: only reached for email/sms — orchestration iterates
    // EXTERNAL_CHANNELS and plan revalidation passes the registry gate
    // (allowedChannels never contains push while no push destination model
    // exists), so narrowing here is safe by construction.
    const channel = intent.channel as ExternalChannel;
    const provider = getProvider(channel);
    const providerName = provider?.name ?? "unconfigured";

    if (worker) {
      const reservation = await workerReserveInitialAttempt(
        db,
        intent.id,
        providerName,
        at,
      );
      if (!reservation || reservation.outcome !== "reserved" ||
          !reservation.attempt_id || !reservation.reserved_number) {
        return (reservation?.outcome ?? "stale") as AttemptOutcomeKind;
      }
      const workerOutcome: ProviderOutcome = provider
        ? await provider
            .send({
              notificationId: intent.notification_id,
              channel,
              destinations,
              content,
              idempotencyKey: `${intent.id}:${reservation.reserved_number}`,
            })
            .catch(() => ({
              status: "failed" as const,
              errorCode: "unknown_provider_failure",
              retryable: true,
            }))
        : {
            status: "failed",
            errorCode: "provider_unavailable",
            retryable: true,
          };
      return workerRecordInitialResult(db, {
        intentId: intent.id,
        attemptId: reservation.attempt_id,
        at,
        outcome: workerOutcome,
      });
    }

    // Reserve the attempt BEFORE invoking the provider. The reservation row is
    // committed first: a crash after this point leaves status 'in_progress'
    // (uncertain, recognizable) instead of a silent double-send.
    const reserved = await db
      .insert(notification_delivery_attempts)
      .values({
        intent_id: intent.id,
        attempt_number: attemptNumber,
        provider: providerName,
        status: "in_progress",
      })
      .onConflictDoNothing()
      .returning({ id: notification_delivery_attempts.id });
    if (reserved.length === 0) {
      // This attempt number already exists (concurrent worker or crash
      // window) — never re-send blindly.
      return "already_reserved";
    }

    const attemptId = reserved[0]!.id;

    if (!provider) {
      // Operational outcome (provider not configured) — distinct from a
      // destination problem. It enters the SAME canonical decision path: the
      // bounded attempt budget (3) prevents a retry storm, and a later retry
      // simply succeeds once a provider is configured.
      return recordProviderResult(db, {
        intentId: intent.id,
        attemptId,
        attemptNumber,
        at,
        outcome: {
          status: "failed",
          errorCode: "provider_unavailable",
          retryable: true,
        },
      });
    }

    const request: DeliveryRequest = {
      notificationId: intent.notification_id,
      channel,
      destinations,
      content,
      // Prompt 6: the key is derived from (intent, attempt). A reconciliation
      // replay of attempt #N presents the SAME key (so a duplicate-safe
      // provider recognizes it); only a genuinely NEW attempt uses a new key.
      idempotencyKey: `${intent.id}:${attemptNumber}`,
    };

    let outcome: ProviderOutcome;
    try {
      outcome = await provider.send(request);
    } catch {
      // Raw provider exception (may embed internals) never propagates.
      outcome = {
        status: "failed",
        errorCode: "unknown_provider_failure",
        retryable: true,
      };
    }

    return recordProviderResult(db, {
      intentId: intent.id,
      attemptId,
      attemptNumber,
      at,
      outcome,
    });
  }

  async function loadIntentFor(
    db: DbExecutor,
    notificationId: string,
    channel: ExternalChannel,
  ): Promise<NotificationDeliveryIntentRow | null> {
    const rows = await db
      .select()
      .from(notification_delivery_intents)
      .where(eq(notification_delivery_intents.notification_id, notificationId));
    return rows.find((row) => row.channel === channel) ?? null;
  }

  async function buildSnapshot(
    db: DbExecutor,
    notification: LoadedNotification,
    recipients: RecipientDestination[],
  ): Promise<DeliverySnapshot> {
    const intentRows = await db
      .select()
      .from(notification_delivery_intents)
      .where(eq(notification_delivery_intents.notification_id, notification.id));

    const attemptRows =
      intentRows.length > 0
        ? await db
            .select()
            .from(notification_delivery_attempts)
            .where(
              inArray(
                notification_delivery_attempts.intent_id,
                intentRows.map((row) => row.id),
              ),
            )
        : [];

    const channels = {} as Record<ExternalChannel, DeliveryChannelSnapshot>;
    for (const channel of EXTERNAL_CHANNELS) {
      const intent = intentRows.find((row) => row.channel === channel) ?? null;
      if (!intent) {
        const plan = evaluateChannel(
          notification.eventType,
          channel,
          recipients,
          deps.preferences,
        );
        channels[channel] = {
          channel,
          planned: false,
          status: "suppressed",
          suppressionReason: plan.reason,
          attemptCount: 0,
          lastAttemptAt: null,
          nextAttemptAt: null,
          errorCode: null,
          retryable: false,
        };
        continue;
      }
      const attempts = attemptRows
        .filter((row) => row.intent_id === intent.id)
        .sort((a, b) => b.started_at.getTime() - a.started_at.getTime());
      const last = attempts[0] ?? null;
      channels[channel] = {
        channel,
        planned: true,
        status: intent.status as DeliveryIntentStatus,
        suppressionReason: null,
        attemptCount: attempts.length,
        lastAttemptAt: last?.started_at ?? null,
        nextAttemptAt: intent.next_attempt_at,
        errorCode: intent.last_error_code,
        retryable: intent.status === "failed_retryable",
      };
    }
    return { notificationId: notification.id, channels };
  }

  function buildWorkerSnapshot(
    notification: LoadedNotification,
    recipients: RecipientDestination[],
    rows: WorkerSnapshotRow[],
  ): DeliverySnapshot {
    const channels = {} as Record<ExternalChannel, DeliveryChannelSnapshot>;
    for (const channel of EXTERNAL_CHANNELS) {
      const row = rows.find((candidate) => candidate.channel === channel);
      if (!row || !row.planned) {
        const plan = evaluateChannel(
          notification.eventType,
          channel,
          recipients,
          deps.preferences,
        );
        channels[channel] = {
          channel,
          planned: false,
          status: "suppressed",
          suppressionReason: plan.reason,
          attemptCount: 0,
          lastAttemptAt: null,
          nextAttemptAt: null,
          errorCode: null,
          retryable: false,
        };
        continue;
      }
      channels[channel] = {
        channel,
        planned: true,
        status: (row.intent_status ?? "ready") as DeliveryIntentStatus,
        suppressionReason: null,
        attemptCount: row.attempt_count,
        lastAttemptAt: row.last_attempt_at,
        nextAttemptAt: row.next_attempt_at,
        errorCode: row.last_error_code,
        retryable: row.intent_status === "failed_retryable",
      };
    }
    return { notificationId: notification.id, channels };
  }

  return {
    /** Read-only view of delivery state per channel (never mutates). */
    async getDeliverySnapshot(
      db: DbExecutor,
      notificationId: string,
      scope: DeliveryScope = {},
    ): Promise<DeliverySnapshot> {
      const worker = scope.worker === true;
      const notification = worker
        ? await workerLoadNotification(db, notificationId, scope.institutionId)
        : await deps.loadNotification(db, notificationId, scope.institutionId);
      if (!notification) throw new NotificationNotFoundError(notificationId);
      const recipients = worker
        ? await workerLoadDestinations(db, notificationId, scope.institutionId)
        : await deps.loadDestinations(db, notificationId, scope.institutionId);
      return worker
        ? buildWorkerSnapshot(
            notification,
            recipients,
            await workerDeliverySnapshot(db, notificationId, scope.institutionId),
          )
        : buildSnapshot(db, notification, recipients);
    },

    /**
     * Idempotent orchestration: ensure one intent per eligible external
     * channel and attempt #1 exactly once. Suppressed channels produce no
     * intent. Terminal intents are left alone (Prompt 6 owns retry).
     */
    async orchestrateDelivery(
      db: DbExecutor,
      notificationId: string,
      scope: DeliveryScope = {},
    ): Promise<DeliverySnapshot> {
      const worker = scope.worker === true;
      const notification = worker
        ? await workerLoadNotification(db, notificationId, scope.institutionId)
        : await deps.loadNotification(db, notificationId, scope.institutionId);
      if (!notification) throw new NotificationNotFoundError(notificationId);
      const recipients = worker
        ? await workerLoadDestinations(db, notificationId, scope.institutionId)
        : await deps.loadDestinations(db, notificationId, scope.institutionId);

      for (const channel of EXTERNAL_CHANNELS) {
        const plan = evaluateChannel(
          notification.eventType,
          channel,
          recipients,
          deps.preferences,
        );
        if (!plan.eligible) continue; // suppression — NO intent row, ever

        if (worker) {
          const ensured = await workerEnsureIntent(
            db,
            notification.id,
            channel,
            scope.institutionId,
          );
          if (!ensured || ensured.status !== "ready" || ensured.prior_attempt) {
            continue; // terminal or attempt #1 already reserved
          }
          await attemptDelivery(
            db,
            {
              id: ensured.id,
              notification_id: notification.id,
              channel,
            } as NotificationDeliveryIntentRow,
            plan.destinations,
            notification,
            1,
            new Date(),
            true,
          );
          continue;
        }

        // Exactly one intent per (notification, channel) — DB-enforced unique.
        const inserted = await db
          .insert(notification_delivery_intents)
          .values({
            notification_id: notification.id,
            channel,
            status: "ready",
          })
          .onConflictDoNothing()
          .returning({ id: notification_delivery_intents.id });

        const intent =
          inserted.length > 0
            ? await db
                .select()
                .from(notification_delivery_intents)
                .where(eq(notification_delivery_intents.id, inserted[0]!.id))
                .then((rows) => rows[0] ?? null)
            : await loadIntentFor(db, notification.id, channel);

        if (!intent) continue;
        if (intent.status !== "ready") continue; // terminal — Prompt 6's concern

        const priorAttempt = await db
          .select({ id: notification_delivery_attempts.id })
          .from(notification_delivery_attempts)
          .where(eq(notification_delivery_attempts.intent_id, intent.id))
          .limit(1);
        if (priorAttempt.length > 0) continue; // attempt #1 already reserved

        await attemptDelivery(db, intent, plan.destinations, notification, 1);
      }

      return worker
        ? buildWorkerSnapshot(
            notification,
            recipients,
            await workerDeliverySnapshot(db, notificationId, scope.institutionId),
          )
        : buildSnapshot(db, notification, recipients);
    },

    /**
     * Single-intent entry point (internal + Prompt-6 reuse). Same attempt #1
     * reservation semantics as orchestrateDelivery; never re-sends.
     */
    async deliverIntent(
      db: DbExecutor,
      intentId: string,
      scope: DeliveryScope = {},
    ): Promise<DeliverySnapshot> {
      const intentRows = await db
        .select()
        .from(notification_delivery_intents)
        .where(eq(notification_delivery_intents.id, intentId))
        .limit(1);
      const intent = intentRows[0] ?? null;
      if (!intent) throw new NotificationNotFoundError(intentId);

      const notification = await deps.loadNotification(
        db,
        intent.notification_id,
        scope.institutionId,
      );
      if (!notification) throw new NotificationNotFoundError(intent.notification_id);
      const recipients = await deps.loadDestinations(
        db,
        intent.notification_id,
        scope.institutionId,
      );

      if (intent.status === "ready") {
        const priorAttempt = await db
          .select({ id: notification_delivery_attempts.id })
          .from(notification_delivery_attempts)
          .where(eq(notification_delivery_attempts.intent_id, intent.id))
          .limit(1);
        if (priorAttempt.length === 0) {
          const plan = evaluateChannel(
            notification.eventType,
            intent.channel as ExternalChannel,
            recipients,
            deps.preferences,
          );
          if (plan.eligible) {
            await attemptDelivery(db, intent, plan.destinations, notification, 1);
          }
        }
      }

      return buildSnapshot(db, notification, recipients);
    },

    /**
     * Prompt 6 — process ONE already-claimed due retry (due-work processor
     * entry point). The caller owns the claim (`leaseToken`); every guard is
     * re-checked here so a stolen/expired lease can never cause a send.
     *
     * Order of checks:
     *  1. the intent still says "retry scheduled" (state may have moved),
     *  2. the claim is still ours (lease token match),
     *  3. the PLAN is re-evaluated from CURRENT state (registry policy,
     *     preference, destination) — preferences decide EVERY attempt; if it
     *     is no longer eligible: no provider call, no attempt row, schedule
     *     cleared, and that suppression is NOT recorded as a failure,
     *  4. attempt number = max(attempt_number) + 1 (server-derived).
     */
    async processDueRetry(
      db: DbExecutor,
      intentId: string,
      at: Date,
      leaseToken: string,
    ): Promise<RetryProcessingOutcome> {
      const snapshot = await loadWorkerDeliverySnapshot(db, intentId, leaseToken);
      if (!snapshot) {
        // Snapshot intentionally hides rows when the lease token does not match.
        // Distinguish stolen/expired lease from a truly missing intent without
        // leaking notification/recipient content (no business action either way).
        const rows = await withRestrictedWorkerRole(db, (tx) =>
          tx
            .select({
              status: notification_delivery_intents.status,
              nextAttemptAt: notification_delivery_intents.next_attempt_at,
              leaseToken: notification_delivery_intents.lease_token,
            })
            .from(notification_delivery_intents)
            .where(eq(notification_delivery_intents.id, intentId))
            .limit(1),
        );
        const row = rows[0];
        if (!row) return "missing";
        if (row.status !== "failed_retryable" || row.nextAttemptAt === null) return "not_due";
        if (row.leaseToken !== leaseToken) return "stale";
        return "missing";
      }
      const { intent, notification } = snapshot;
      if (intent.status !== "failed_retryable" || intent.next_attempt_at === null) {
        return "not_due"; // finished elsewhere (stale claim) — never re-send
      }
      if (intent.lease_token !== leaseToken) {
        return "stale"; // lease was released or stolen by another processor
      }
      if (!notification) return "missing";
      const recipients = snapshot.recipients;
      const plan = evaluateChannel(
        notification.eventType,
        intent.channel as ExternalChannel,
        recipients,
        deps.preferences,
      );

      if (!plan.eligible) {
        // Suppressed before the retry: consume NO attempt and record NO
        // failure — only release the claim and drop the schedule.
        await withRestrictedWorkerRole(db, (tx) =>
          tx.execute(sql`
            SELECT "app_security"."due_work_suppress_retry"(
              ${intentId}::uuid, ${at.toISOString()}::timestamptz,
              ${leaseToken}::uuid
            )
          `),
        );
        return "suppressed";
      }
      if (snapshot.hasInProgressAttempt) return "in_progress_present";
      return attemptClaimedDelivery(db, {
        intentId,
        notificationId: intent.notification_id,
        channel: intent.channel as ExternalChannel,
        leaseToken,
        destinations: plan.destinations,
        content: notification,
        at,
      });
    },

    /**
     * Prompt 6 — reconcile ONE stale `in_progress` attempt (uncertain state).
     *
     * The attempt reservation was committed before the provider was invoked,
     * so a crash leaves exactly this shape. Rules:
     *  - `reconciled_at` is written BEFORE any replay => at most ONE idempotent
     *    replay ever runs for an attempt (second unknown => parked),
     *  - the replay uses the ORIGINAL attempt row and the SAME idempotency key
     *    (`intent:attempt`), so a duplicate-safe provider recognizes it,
     *  - a provider that answers definitively closes the attempt normally and
     *    re-enters the canonical retry decision,
     *  - no provider, no eligible plan, or another unanswered replay => the
     *    intent is parked as `uncertain`: no automatic attempt runs again.
     */
    async reconcileAttempt(
      db: DbExecutor,
      intentId: string,
      at: Date,
      leaseToken: string,
    ): Promise<ReconcileOutcome> {
      const snapshot = await loadWorkerDeliverySnapshot(db, intentId, leaseToken);
      if (!snapshot) return "missing";
      const { intent, notification } = snapshot;
      if (
        intent.status === "succeeded" ||
        intent.status === "failed_permanent" ||
        intent.status === "exhausted" ||
        intent.status === "uncertain"
      ) {
        return "already_terminal";
      }
      if (intent.lease_token !== leaseToken) return "stale";

      const channel = intent.channel as ExternalChannel;
      const provider = getProvider(channel);
      if (!provider) {
        // Nothing can prove the outcome — and never a blind resend.
        await parkUncertain(db, intentId, at, leaseToken);
        return "parked_uncertain";
      }

      const reservations = await withRestrictedWorkerRole(db, (tx) =>
        tx.execute<{
          outcome: string;
          attempt_id: string | null;
          attempt_number: number | null;
        }>(sql`
          SELECT * FROM "app_security"."due_work_reserve_reconciliation"(
            ${intentId}::uuid, ${leaseToken}::uuid,
            ${at.toISOString()}::timestamptz
          )
        `),
      );
      const reservation = reservations[0];
      if (!reservation) return "nothing_to_reconcile";
      if (reservation.outcome === "missing") return "missing";
      if (reservation.outcome === "already_terminal") return "already_terminal";
      if (reservation.outcome === "stale") return "stale";
      if (reservation.outcome === "nothing_to_reconcile") return "nothing_to_reconcile";
      if (reservation.outcome === "already_reconciled") {
        await parkUncertain(db, intentId, at, leaseToken);
        return "parked_uncertain";
      }
      if (
        reservation.outcome !== "reserved" ||
        !reservation.attempt_id ||
        !reservation.attempt_number
      ) {
        return "stale";
      }

      const recipients = snapshot.recipients;
      const plan = notification
        ? evaluateChannel(
            notification.eventType,
            channel,
            recipients,
            deps.preferences,
          )
        : { eligible: false, reason: "policy" as const, destinations: [] };
      if (!notification || !plan.eligible) {
        // The channel is no longer permitted (preference/policy/destination):
        // we do not send, and we cannot resolve the outcome -> parked.
        await parkUncertain(db, intentId, at, leaseToken);
        return "parked_uncertain";
      }

      let outcome: ProviderOutcome | null;
      try {
        outcome = await provider.send({
          notificationId: intent.notification_id,
          channel,
          destinations: plan.destinations,
          content: notification,
          // SAME key as the original invocation of this attempt number.
          idempotencyKey: `${intent.id}:${reservation.attempt_number}`,
        });
      } catch {
        outcome = null; // no answer again -> park, never a second replay
      }

      if (outcome === null) {
        await parkUncertain(db, intentId, at, leaseToken);
        return "parked_uncertain";
      }

      // Definitive answer: close the ORIGINAL attempt row and apply the
      // canonical decision (succeeded / schedule / terminal / exhausted).
      return persistClaimedProviderResult(db, {
        intentId: intent.id,
        attemptId: reservation.attempt_id,
        attemptNumber: reservation.attempt_number,
        leaseToken,
        at,
        outcome,
      });
    },

    /** Attempt history for one notification (internal/diagnostics surface). */
    async listDeliveryAttempts(
      db: DbExecutor,
      notificationId: string,
      scope: DeliveryScope = {},
    ): Promise<DeliveryAttemptDto[]> {
      const rows = await db
        .select({
          id: notification_delivery_attempts.id,
          intentId: notification_delivery_attempts.intent_id,
          channel: notification_delivery_intents.channel,
          attemptNumber: notification_delivery_attempts.attempt_number,
          provider: notification_delivery_attempts.provider,
          status: notification_delivery_attempts.status,
          providerMessageId: notification_delivery_attempts.provider_message_id,
          errorCode: notification_delivery_attempts.error_code,
          retryable: notification_delivery_attempts.retryable,
          startedAt: notification_delivery_attempts.started_at,
          completedAt: notification_delivery_attempts.completed_at,
          reconciledAt: notification_delivery_attempts.reconciled_at,
        })
        .from(notification_delivery_attempts)
        .innerJoin(
          notification_delivery_intents,
          eq(notification_delivery_attempts.intent_id, notification_delivery_intents.id),
        )
        .innerJoin(
          notifications,
          eq(notification_delivery_intents.notification_id, notifications.id),
        )
        .where(
          scope.institutionId
            ? and(
                eq(notification_delivery_intents.notification_id, notificationId),
                eq(notifications.institution_id, scope.institutionId),
              )
            : eq(notification_delivery_intents.notification_id, notificationId),
        )
        .orderBy(asc(notification_delivery_attempts.started_at));

      return rows.map((row) => ({
        id: row.id,
        intentId: row.intentId,
        channel: row.channel as ExternalChannel,
        attemptNumber: row.attemptNumber,
        provider: row.provider,
        status: row.status as DeliveryAttemptStatus,
        providerMessageId: row.providerMessageId,
        errorCode: row.errorCode,
        retryable: row.retryable,
        startedAt: row.startedAt,
        completedAt: row.completedAt,
        reconciledAt: row.reconciledAt,
      }));
    },
  };
}

type NotificationDeliveryIntentRow =
  typeof notification_delivery_intents.$inferSelect;

/** Default (production) dependencies — exported for scoped test construction. */
export const defaultDeliveryDeps = {
  loadNotification: defaultLoadNotification,
  loadDestinations: defaultLoadDestinations,
};

/** Default instance wired to the real DB + Prompt-4 preference service. */
export const notificationDeliveryService = createNotificationDeliveryService({
  ...defaultDeliveryDeps,
  preferences: notificationPreferencesService,
});

export type NotificationDeliveryService = ReturnType<
  typeof createNotificationDeliveryService
>;
