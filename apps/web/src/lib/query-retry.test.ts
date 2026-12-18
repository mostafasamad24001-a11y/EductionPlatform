import { describe, it, expect } from "vitest";
import { shouldRetryQuery, MUTATION_RETRY } from "./query-retry";
import { ApiClientError } from "./api-client";

function apiError(status: number): ApiClientError {
  return new ApiClientError(status, {
    code: `E_${status}`,
    message: `status ${status}`,
  });
}

function abortError(): Error {
  return new DOMException("The operation was aborted.", "AbortError");
}

describe("shouldRetryQuery — Prompt 8 retry policy", () => {
  it("retries transient 5xx failures exactly once (bounded)", () => {
    for (const status of [500, 502, 503, 504]) {
      expect(shouldRetryQuery(0, apiError(status))).toBe(true);
      expect(shouldRetryQuery(1, apiError(status))).toBe(false);
      expect(shouldRetryQuery(2, apiError(status))).toBe(false);
    }
  });

  it("never retries deterministic 4xx client/business failures", () => {
    for (const status of [400, 401, 403, 404, 409, 422]) {
      expect(shouldRetryQuery(0, apiError(status))).toBe(false);
    }
  });

  it("never retries 429 (rate limiting stays authoritative — no storm)", () => {
    expect(shouldRetryQuery(0, apiError(429))).toBe(false);
  });

  it("never treats cancellation as a retryable failure", () => {
    expect(shouldRetryQuery(0, abortError())).toBe(false);
    const named = new Error("aborted");
    named.name = "AbortError";
    expect(shouldRetryQuery(0, named)).toBe(false);
  });

  it("retries network failures (fetch TypeError) once", () => {
    const network = new TypeError("Failed to fetch");
    expect(shouldRetryQuery(0, network)).toBe(true);
    expect(shouldRetryQuery(1, network)).toBe(false);
  });

  it("does not retry unknown/deterministic errors (parse, logic)", () => {
    expect(shouldRetryQuery(0, new Error("boom"))).toBe(false);
    expect(shouldRetryQuery(0, new Error("invalid zod payload"))).toBe(false);
  });

  it("is bounded: no retry after the first retry attempt regardless of error", () => {
    expect(shouldRetryQuery(1, apiError(500))).toBe(false);
    expect(shouldRetryQuery(3, apiError(500))).toBe(false);
    expect(shouldRetryQuery(99, new TypeError("Failed to fetch"))).toBe(false);
  });

  it("mutations are never auto-replayed", () => {
    expect(MUTATION_RETRY).toBe(0);
  });
});
