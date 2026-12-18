import { describe, expect, it } from "vitest";
import { canonicalizeRecurrence } from "./recurrence-canonical.js";
import { expandRecurrence, RecurrenceLimitError } from "./recurrence-expansion.js";

function definition(patch: Record<string, unknown> = {}) {
  return canonicalizeRecurrence({
    subjectOfferingId: "11111111-1111-4111-8111-111111111111", frequency: "weekly",
    intervalWeeks: 1, weekdays: [1], startsOn: "2026-09-07",
    termination: { type: "occurrenceCount", occurrenceCount: 3 },
    startTime: "09:00", endTime: "10:00", ...patch,
  });
}

describe("weekly recurrence expansion", () => {
  it("includes selected startsOn and returns ascending dates", () => {
    expect(expandRecurrence(definition())).toEqual(["2026-09-07", "2026-09-14", "2026-09-21"]);
  });
  it("skips earlier weekdays in the anchor week", () => {
    expect(expandRecurrence(definition({ startsOn: "2026-09-09", weekdays: [1, 5], termination: { type: "occurrenceCount", occurrenceCount: 3 } }))).toEqual(["2026-09-11", "2026-09-14", "2026-09-18"]);
  });
  it("supports inclusive endsOn, interval weeks, year and leap boundaries", () => {
    expect(expandRecurrence(definition({ intervalWeeks: 2, weekdays: [1, 3], termination: { type: "endsOn", endsOn: "2026-09-21" } }))).toEqual(["2026-09-07", "2026-09-09", "2026-09-21"]);
    expect(expandRecurrence(definition({ startsOn: "2028-02-28", weekdays: [1, 2, 3, 4], termination: { type: "occurrenceCount", occurrenceCount: 4 } }))).toEqual(["2028-02-28", "2028-02-29", "2028-03-01", "2028-03-02"]);
  });
  it("fails closed beyond 366 days or 64 occurrences", () => {
    expect(() => expandRecurrence(definition({ termination: { type: "endsOn", endsOn: "2027-09-08" } }))).toThrow(RecurrenceLimitError);
    expect(() => expandRecurrence(definition({ weekdays: [1, 2, 3, 4, 5, 6, 7], termination: { type: "occurrenceCount", occurrenceCount: 65 } }))).toThrow(RecurrenceLimitError);
  });
});
