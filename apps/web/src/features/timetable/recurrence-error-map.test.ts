import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import { mapRecurrenceError } from "./recurrence-error-map";

describe("recurrence error mapping", () => {
  it("maps the exact idempotency mismatch without exposing internals", () => {
    const error = new ApiClientError(409, { code: "SCHEDULED_SESSION_RECURRENCE_IDEMPOTENCY_KEY_REUSED", message: "internal" });
    expect(mapRecurrenceError(error)).toContain("Start a new recurrence");
    expect(mapRecurrenceError(error)).not.toContain("internal");
  });
  it("maps occurrence bounds safely", () => {
    const error = new ApiClientError(400, { code: "SCHEDULED_SESSION_RECURRENCE_OCCURRENCE_LIMIT_EXCEEDED", message: "internal" });
    expect(mapRecurrenceError(error)).toContain("64-occurrence");
  });
});
