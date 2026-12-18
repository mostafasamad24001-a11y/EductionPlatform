/**
 * Prompt 6 — canonical retry policy unit tests (no database, no provider).
 *
 * These tests pin the DECLARED central implementation policy (the repository
 * contains no numeric retry rule, so the policy is declared in
 * notification-retry-policy.ts and nowhere else):
 *   attempts 3 total (1 + 2 retries), ladder 60s -> 300s, deterministic,
 *   Retry-After honoured but clamped to [0, 300s], permanent/unknown failures
 *   fail closed to terminal, exhausted carries no schedule.
 */

import { describe, expect, it } from "vitest";
import {
  RETRY_POLICY,
  classifyFailure,
  decideRetry,
  delayForAttempt,
  effectiveDelayMs,
} from "./notification-retry-policy.js";

const temporary = {
  errorCode: "email_provider_temporary_failure",
  recordedRetryable: true,
} as const;

const permanent = {
  errorCode: "email_provider_permanent_failure",
  recordedRetryable: false,
} as const;

describe("retry policy — attempt budget", () => {
  it("allows exactly attempt #1 plus two automatic retries", () => {
    expect(RETRY_POLICY.maxAttempts).toBe(3);

    expect(decideRetry({ failedAttemptNumber: 1, ...temporary }).action).toBe("schedule");
    expect(decideRetry({ failedAttemptNumber: 2, ...temporary }).action).toBe("schedule");
    expect(decideRetry({ failedAttemptNumber: 3, ...temporary }).action).toBe("exhausted");
    expect(decideRetry({ failedAttemptNumber: 4, ...temporary }).action).toBe("exhausted");
  });

  it("never schedules anything for a terminal decision", () => {
    const terminalNow = decideRetry({ failedAttemptNumber: 1, ...permanent });
    expect(terminalNow.action).toBe("terminal");
    expect(terminalNow.delayMs).toBe(0);

    const exhausted = decideRetry({ failedAttemptNumber: 3, ...temporary });
    expect(exhausted.action).toBe("exhausted");
    expect(exhausted.delayMs).toBe(0);
  });
});

describe("retry policy — backoff ladder", () => {
  it("is deterministic with no jitter: 60s then the 5-minute cap", () => {
    expect(delayForAttempt(1)).toBe(60_000);
    expect(delayForAttempt(2)).toBe(300_000);
    expect(delayForAttempt(3)).toBe(300_000);
    expect(RETRY_POLICY.maxDelayMs).toBe(300_000);
    expect(RETRY_POLICY.firstRetryDelayMs).toBe(60_000);

    const samples = Array.from({ length: 10 }, () =>
      decideRetry({ failedAttemptNumber: 1, ...temporary }).delayMs,
    );
    expect(new Set(samples)).toEqual(new Set([60_000]));
  });

  it("never produces an immediate loop for an ordinary retryable failure", () => {
    expect(decideRetry({ failedAttemptNumber: 1, ...temporary }).delayMs).toBe(60_000);
    expect(decideRetry({ failedAttemptNumber: 2, ...temporary }).delayMs).toBe(300_000);
  });
});

describe("retry policy — failure classification (fail closed)", () => {
  it("classifies every provider category the delivery layer records", () => {
    expect(classifyFailure({ errorCode: "email_provider_temporary_failure", recordedRetryable: true })).toBe(
      "retryable",
    );
    expect(classifyFailure({ errorCode: "sms_provider_permanent_failure", recordedRetryable: false })).toBe(
      "terminal",
    );
    expect(classifyFailure({ errorCode: "rate_limited", recordedRetryable: true })).toBe("retryable");
    expect(classifyFailure({ errorCode: "invalid_destination", recordedRetryable: false })).toBe("terminal");
    expect(classifyFailure({ errorCode: "provider_unavailable", recordedRetryable: true })).toBe("retryable");
    expect(classifyFailure({ errorCode: "unknown_provider_failure", recordedRetryable: true })).toBe(
      "retryable",
    );
    expect(
      classifyFailure({
        errorCode: "email_provider_configuration_failure",
        recordedRetryable: false,
      }),
    ).toBe("terminal");
    expect(
      classifyFailure({
        errorCode: "email_provider_quota_exceeded",
        recordedRetryable: false,
      }),
    ).toBe("terminal");
  });

  it("never silently retries an unknown failure category", () => {
    // Even when a provider claimed it was retryable, a code this policy has
    // never seen is terminal — fail closed, error code preserved upstream.
    expect(
      classifyFailure({ errorCode: "some_future_provider_code", recordedRetryable: true }),
    ).toBe("terminal");
    const decision = decideRetry({
      failedAttemptNumber: 1,
      errorCode: "some_future_provider_code",
      recordedRetryable: true,
    });
    expect(decision.action).toBe("terminal");
    expect(decision.delayMs).toBe(0);
  });

  it("classifies deterministically (same input, same decision)", () => {
    const first = decideRetry({ failedAttemptNumber: 2, ...temporary, retryAfterMs: 45_000 });
    const second = decideRetry({ failedAttemptNumber: 2, ...temporary, retryAfterMs: 45_000 });
    expect(second).toEqual(first);
  });
});

describe("retry policy — Retry-After handling", () => {
  it("honours a provider hint inside the allowed window", () => {
    expect(effectiveDelayMs(1, 90_000)).toBe(90_000);
    expect(effectiveDelayMs(1, 10_000)).toBe(10_000);
    expect(decideRetry({ failedAttemptNumber: 1, errorCode: "rate_limited", recordedRetryable: true, retryAfterMs: 90_000 }).delayMs).toBe(90_000);
  });

  it("clamps hints into [0, maxDelayMs] and falls back to the ladder otherwise", () => {
    expect(effectiveDelayMs(1, 900_000)).toBe(300_000); // capped
    expect(effectiveDelayMs(1, -5_000)).toBe(0); // clamped to the floor
    expect(effectiveDelayMs(1, Number.NaN)).toBe(60_000); // unusable -> ladder
    expect(effectiveDelayMs(1, null)).toBe(60_000);
    expect(effectiveDelayMs(1, undefined)).toBe(60_000);
    expect(effectiveDelayMs(2, null)).toBe(300_000);
  });
});
