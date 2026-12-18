/**
 * Prompt 6 — CANONICAL retry policy (one place, no per-module copies).
 *
 * Source status: the repository defines no numeric retry rule (V1 had no
 * external delivery at all, so no source threshold exists), therefore these
 * values are a DECLARED, DOCUMENTED IMPLEMENTATION POLICY — not an invented
 * hidden constant. They are referenced by the scheduler, the provider
 * classification, the docs and the tests, so there is exactly one truth.
 *
 *   attempts total : 3  (attempt #1 + exactly 2 automatic retries)
 *   retry #1 delay : 60_000 ms after attempt #1 fails retryably
 *   retry #2 delay : 300_000 ms after attempt #2 fails retryably (cap)
 *   Retry-After    : honoured when the provider supplies it, clamped to
 *                    [0, 300_000] ms — never negative, never longer than the
 *                    cap, never an immediate loop (minimum effective delay
 *                    when no hint exists is the 60s ladder step).
 *
 * Deliberately excluded: jitter/randomness (deterministic tests), per-channel
 * overrides (no source backs a difference), institution configurability (no
 * source) and any polling loop (the processor only runs when called).
 *
 * Terminal rules this policy can never violate:
 *  - `failed_permanent` (and a fail-closed unknown code) is never rescheduled,
 *  - `uncertain` is never rescheduled (possible external success),
 *  - attempt number is SERVER-derived from the attempt table, never client-set,
 *  - the provider idempotency key is derived from (intent, attempt) so a
 *    reconciliation replay never looks like a new send.
 */

/** Canonical retry policy values (see header for the source of these numbers). */
export const RETRY_POLICY = {
  /** Attempts per logical delivery, INCLUDING attempt #1. */
  maxAttempts: 3,
  /** First retry delay (deterministic, no jitter). */
  firstRetryDelayMs: 60_000,
  /** Backoff ceiling and Retry-After ceiling. */
  maxDelayMs: 300_000,
  /**
   * How long a processor claim (lease) survives before another run may take
   * the same work. It is ALSO the uncertainty threshold: an attempt still
   * `in_progress` longer than this, with no live lease, is a crash leftover
   * and goes to reconciliation instead of a new attempt. Must comfortably
   * exceed the provider invocation time (the local fakes are synchronous).
   */
  claimLeaseMs: 30_000,
} as const;

/**
 * Delay ladder indexed by the attempt that just failed (1-based):
 * attempt #1 -> 60s, attempt #2 -> 300s (cap), any later step stays at the
 * cap. With maxAttempts = 3 the observable schedule is exactly [60s, 300s].
 */
export function delayForAttempt(failedAttemptNumber: number): number {
  if (failedAttemptNumber <= 1) return RETRY_POLICY.firstRetryDelayMs;
  return RETRY_POLICY.maxDelayMs;
}

/**
 * Failure classification. The set of error codes the delivery layer can
 * record is CLOSED (providers normalize into it), so this switch is
 * exhaustive; anything not listed is "unknown" and is never silently retried.
 *
 * - retryable : transient category -> eligible for a scheduled retry
 * - terminal  : permanent category, or an unclassifiable code (fail-closed)
 */
export type FailureClass = "retryable" | "terminal";

export interface FailureSignal {
  /** Normalized error code recorded on the attempt/intent. */
  readonly errorCode: string;
  /** Prompt-5 normalized retryable flag (used only for unknown codes). */
  readonly recordedRetryable: boolean | null;
}

/**
 * Map a recorded failure to its canonical class.
 *
 * `provider_unavailable` stays retryable ON PURPOSE: it is an operational
 * state (provider not configured), not a destination failure, and the bounded
 * attempt budget (3) prevents a retry storm — a later retry simply succeeds
 * once the provider is configured.
 *
 * `unknown_provider_failure` (adapter threw, Prompt-5 normalized it to a
 * failed+retryable attempt) is retried under the same bounded budget; the
 * genuine uncertainty case is a provider that NEVER answers, which is the
 * `in_progress` crash window and is handled by reconciliation, not here.
 */
export function classifyFailure(signal: FailureSignal): FailureClass {
  const { errorCode, recordedRetryable } = signal;

  // Channel-scoped provider categories emitted by the provider registry.
  if (errorCode.endsWith("_provider_temporary_failure")) return "retryable";
  if (errorCode.endsWith("_provider_permanent_failure")) return "terminal";

  switch (errorCode) {
    case "provider_unavailable":
      return "retryable";
    case "unknown_provider_failure":
      return "retryable";
    case "rate_limited":
      return "retryable";
    case "invalid_destination":
      return "terminal";
    default:
      // Unclassifiable category -> FAIL CLOSED. The Prompt-5 recorded flag
      // must not be able to schedule a retry for a code this policy has
      // never seen: unknown failure categories are never silently retried.
      void recordedRetryable;
      return "terminal";
  }
}

export type RetryAction =
  /** Schedule attempt N+1 at now + delayMs (status stays failed_retryable). */
  | "schedule"
  /** Terminal permanent failure: failed_permanent, no schedule ever. */
  | "terminal"
  /** Retry budget spent: exhausted, no schedule ever. */
  | "exhausted";

export interface RetryDecision {
  readonly action: RetryAction;
  /** Milliseconds until the next attempt; 0 when nothing is scheduled. */
  readonly delayMs: number;
  readonly failureClass: FailureClass;
}

export interface RetryDecisionInput {
  /** The attempt that just produced this failure (1-based, server-derived). */
  readonly failedAttemptNumber: number;
  readonly errorCode: string;
  readonly recordedRetryable: boolean | null;
  /** Provider Retry-After hint in ms, when the provider supplied one. */
  readonly retryAfterMs?: number | null;
}

/**
 * The whole retry decision in one pure function: classification, budget and
 * schedule. Nothing else in the codebase may invent a retry rule.
 */
export function decideRetry(input: RetryDecisionInput): RetryDecision {
  const failureClass = classifyFailure({
    errorCode: input.errorCode,
    recordedRetryable: input.recordedRetryable,
  });

  if (failureClass === "terminal") {
    return { action: "terminal", delayMs: 0, failureClass };
  }

  if (input.failedAttemptNumber >= RETRY_POLICY.maxAttempts) {
    return { action: "exhausted", delayMs: 0, failureClass };
  }

  return {
    action: "schedule",
    delayMs: effectiveDelayMs(input.failedAttemptNumber, input.retryAfterMs),
    failureClass,
  };
}

/**
 * Delay before the NEXT attempt: the ladder step for the attempt that just
 * failed, overridden by a provider Retry-After hint clamped to
 * [0, maxDelayMs]. A hint of 0 means "retry immediately" only when the
 * provider explicitly says so; it is still recorded as a schedule (never a
 * hidden immediate loop inside one process run) and is clamped away from
 * negative/NaN values.
 */
export function effectiveDelayMs(
  failedAttemptNumber: number,
  retryAfterMs?: number | null,
): number {
  const ladder = delayForAttempt(failedAttemptNumber);
  if (retryAfterMs === null || retryAfterMs === undefined) return ladder;
  if (!Number.isFinite(retryAfterMs)) return ladder;
  const clamped = Math.min(Math.max(retryAfterMs, 0), RETRY_POLICY.maxDelayMs);
  return clamped;
}
