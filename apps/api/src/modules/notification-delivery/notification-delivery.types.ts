/**
 * Prompt 5 — notification delivery contracts (provider-neutral).
 *
 * Layer separation (absolute):
 *   DOMAIN EVENT  = "assignment published" (source domain, never delivery)
 *   NOTIFICATION  = committed notifications row (in-app materialization)
 *   DELIVERY PLAN = registry policy + preference resolution (which channels)
 *   DELIVERY INTENT = one logical external send unit per (notification, channel)
 *   DELIVERY ATTEMPT = one concrete provider invocation (attempt #1..#N)
 *   PROVIDER RESULT  = normalized outcome (succeeded / failed+retryable flag)
 *
 * Prompt 6 adds scheduling ON TOP of these layers without merging them:
 *   RETRY SCHEDULE  = next_attempt_at on the INTENT (same notification, same
 *                     intent, a NEW attempt row per invocation)
 *   REMINDER        = a NEW source-driven Notification (never a retry)
 *
 * Nothing in this file is a provider SDK type. Production adapters remain
 * behind ChannelProvider; the current source-backed adapter is Resend email,
 * while SMS and push have no production implementation.
 */

/** External channels the Prompt-5 orchestrator plans. */
export type ExternalChannel = "email" | "sms";

/**
 * Intent lifecycle (typed, never free strings).
 * - ready             : no completed attempt yet.
 * - failed_retryable  : retryable failure with a SCHEDULED next attempt
 *                       (next_attempt_at set) — the only state that ever
 *                       carries a retry schedule.
 * - succeeded         : provider accepted. Terminal.
 * - failed_permanent  : terminal provider category (and fail-closed bucket
 *                       for an unclassifiable error code). Terminal.
 * - exhausted         : retryable, but the canonical max-attempt rule was
 *                       reached. Terminal — no future attempt exists.
 * - uncertain         : provider outcome unknowable (reconciliation could
 *                       not resolve it). Terminal for automation: NO
 *                       automatic attempt runs again, because a resend
 *                       could duplicate a real communication.
 */
export type DeliveryIntentStatus =
  | "ready"
  | "succeeded"
  | "failed_retryable"
  | "failed_permanent"
  | "exhausted"
  | "uncertain";

/** Attempt lifecycle status. 'in_progress' = committed reservation (crash window). */
export type DeliveryAttemptStatus = "in_progress" | "succeeded" | "failed";

/** Why a channel produced NO intent. Absence of intent = not a failure. */
export type SuppressionReason = "policy" | "preference" | "destination";

export interface DeliveryChannelSnapshot {
  channel: ExternalChannel;
  /**
   * planned=true when an intent row exists for this channel.
   * planned=false with suppressionReason set means SUPPRESSED (by policy,
   * preference, or missing destination) — never a delivery failure.
   */
  planned: boolean;
  status: DeliveryIntentStatus | "suppressed";
  suppressionReason: SuppressionReason | null;
  attemptCount: number;
  lastAttemptAt: Date | null;
  /**
   * Prompt 6: the canonical instant attempt N+1 becomes due. NULL on every
   * terminal state (success / permanent / exhausted / uncertain) and while
   * no retry is scheduled.
   */
  nextAttemptAt: Date | null;
  errorCode: string | null;
  retryable: boolean;
}

export interface DeliverySnapshot {
  notificationId: string;
  channels: Record<ExternalChannel, DeliveryChannelSnapshot>;
}

export interface DeliveryAttemptDto {
  id: string;
  intentId: string;
  channel: ExternalChannel;
  attemptNumber: number;
  provider: string;
  status: DeliveryAttemptStatus;
  providerMessageId: string | null;
  errorCode: string | null;
  retryable: boolean | null;
  startedAt: Date;
  completedAt: Date | null;
  /**
   * Prompt 6: non-null when the single idempotent reconciliation replay of
   * this (already reserved) attempt has been started.
   */
  reconciledAt: Date | null;
}

/**
 * Provider invocation request. Destinations travel in-memory only — they are
 * never persisted on intents/attempts (privacy rule: no email address, no
 * phone number, no token, no message body in delivery records).
 */
export interface DeliveryRequest {
  notificationId: string;
  channel: ExternalChannel;
  /** Eligible, non-empty destination addresses (already resolved server-side). */
  destinations: string[];
  /** Snapshotted notification text; external providers must not fetch or infer content. */
  content: { title: string; body: string };
  /** Deterministic idempotency key: `${intentId}:${attemptNumber}`. */
  idempotencyKey: string;
}

/**
 * Normalized provider outcome. Real provider errors are mapped to a SAFE
 * error code string; raw provider payloads/messages never cross this
 * boundary (safe diagnostics rule).
 */
export type ProviderOutcome =
  | { status: "succeeded"; providerMessageId?: string }
  | {
      status: "failed";
      errorCode: string;
      retryable: boolean;
      /**
       * Prompt 6: provider-supplied Retry-After hint in milliseconds. The
       * canonical policy honours it (clamped) instead of the backoff ladder.
       */
      retryAfterMs?: number;
    };

/** Provider-neutral contract. Prompt-5 implements only local fakes. */
export interface ChannelProvider {
  readonly name: string;
  readonly channel: ExternalChannel;
  send(request: DeliveryRequest): Promise<ProviderOutcome>;
}
