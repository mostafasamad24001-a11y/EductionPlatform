import { describe, expect, it } from "vitest";
import { isLateSubmission } from "./assignment-response.js";

describe("isLateSubmission", () => {
  const dueAt = new Date("2026-10-24T10:00:00.000Z");

  it("uses the strict due-time comparison", () => {
    expect(isLateSubmission(new Date("2026-10-24T10:00:00.000Z"), dueAt)).toBe(false);
    expect(isLateSubmission(new Date("2026-10-24T10:00:01.000Z"), dueAt)).toBe(true);
  });

  it("does not classify a submission as late when no due time exists", () => {
    expect(isLateSubmission(new Date("2026-10-24T10:00:01.000Z"), null)).toBe(false);
  });
});
