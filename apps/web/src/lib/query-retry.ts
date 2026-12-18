import { ApiClientError } from "@/lib/api-client";

/**
 * Central query retry decision (PHASE 2 PROMPT 8).
 *
 * Rules:
 * - Abort/cancellation is not a failure — never retried (no retry loops on
 *   cancelled queries, no false "something went wrong" paths).
 * - Deterministic client/business failures (4xx: 400/401/403/404/409) are
 *   never retried — a replay cannot change the answer.
 * - 429 is never retried here: Prompt-3 rate limiting stays authoritative and
 *   an automatic retry would hammer the endpoint (no retry storm). The
 *   central API client surfaces the ApiClientError; Retry-After-aware backoff
 *   remains a deliberate future opt-in, not a default loop.
 * - 5xx and network failures are transient: bounded retry (one attempt) with
 *   TanStack's exponential retryDelay backoff.
 *
 * Auth refresh (Prompt 5 single-flight replay) is NOT this function: the API
 * client already replays one request after a confirmed refresh; a subsequent
 * definitive 401 falls through here as non-retryable.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount > 0) return false; // bounded: at most one retry

  if (
    error instanceof DOMException &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  ) {
    return false;
  }
  if (error instanceof Error && error.name === "AbortError") return false;

  if (error instanceof ApiClientError) {
    return error.status >= 500;
  }

  // fetch() network failures surface as TypeError ("Failed to fetch").
  if (error instanceof TypeError) return true;

  return false;
}

/**
 * Mutations default to zero retries (non-idempotent writes must not be
 * auto-replayed). Kept as an explicit exported constant so the policy is
 * testable and intentional rather than a buried default.
 */
export const MUTATION_RETRY = 0;
