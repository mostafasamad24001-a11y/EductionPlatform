import { describe, expect, it } from "vitest";
import { canonicalizeRecurrence, recurrenceDefinitionsEqual } from "./recurrence-canonical.js";

const base = {
  subjectOfferingId: "11111111-1111-4111-8111-111111111111",
  frequency: "weekly" as const, intervalWeeks: 1, weekdays: [5, 1, 5], startsOn: "2026-09-01",
  termination: { type: "occurrenceCount" as const, occurrenceCount: 8 },
  startTime: "09:00", endTime: "10:00",
  teacherMembershipIds: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
  location: "  Room 1  ", notes: "   ",
};

describe("recurrence canonical definition", () => {
  it("deduplicates and orders weekdays and teachers and normalizes text", () => {
    expect(canonicalizeRecurrence(base)).toMatchObject({
      weekdays: [1, 5], teacherMembershipIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
      location: "Room 1", notes: null,
    });
  });
  it("treats reordered arrays and equivalent whitespace as equal", () => {
    const left = canonicalizeRecurrence(base);
    const right = canonicalizeRecurrence({ ...base, weekdays: [1, 5], teacherMembershipIds: [...base.teacherMembershipIds].reverse(), location: "Room 1", notes: null });
    expect(recurrenceDefinitionsEqual(left, right)).toBe(true);
  });
  it("detects termination and other canonical mismatches", () => {
    const left = canonicalizeRecurrence(base);
    expect(recurrenceDefinitionsEqual(left, canonicalizeRecurrence({ ...base, intervalWeeks: 2 }))).toBe(false);
    expect(recurrenceDefinitionsEqual(left, canonicalizeRecurrence({ ...base, termination: { type: "endsOn", endsOn: "2026-10-01" } }))).toBe(false);
  });
  it("normalizes an omitted recurrence room to canonical null", () => {
    expect(canonicalizeRecurrence(base).roomId).toBeNull();
    expect(recurrenceDefinitionsEqual(canonicalizeRecurrence(base), canonicalizeRecurrence({ ...base, roomId: null }))).toBe(true);
  });
  it("treats a changed recurrence room as an idempotency mismatch", () => {
    const left = canonicalizeRecurrence({ ...base, roomId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" });
    const right = canonicalizeRecurrence({ ...base, roomId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" });
    expect(recurrenceDefinitionsEqual(left, right)).toBe(false);
  });

  it("normalizes omitted session type to null and includes it in idempotency equality", () => {
    const canonical = canonicalizeRecurrence(base);
    expect(canonical.sessionTypeId).toBeNull();
    expect(recurrenceDefinitionsEqual(canonical, canonicalizeRecurrence({ ...base, sessionTypeId: "99999999-9999-4999-8999-999999999999" }))).toBe(false);
  });
});
