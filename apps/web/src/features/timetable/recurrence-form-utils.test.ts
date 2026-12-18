import { describe, expect, it } from "vitest";
import { buildRecurrenceDefinition, recurrenceDefinitionFingerprint } from "./recurrence-form-utils";

const values = { subjectOfferingId: "11111111-1111-4111-8111-111111111111", intervalWeeks: 1,
  weekdays: [5, 1, 5], startsOn: "2026-09-07", terminationType: "occurrenceCount" as const,
  endsOn: "", occurrenceCount: 3, startTime: "09:00", endTime: "10:00",
  teacherMembershipIds: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
  location: " Room 1 ", notes: "  ", };

describe("recurrence form utilities", () => {
  it("builds a normalized bounded definition", () => {
    expect(buildRecurrenceDefinition(values)).toMatchObject({ weekdays: [1, 5],
      teacherMembershipIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
      location: "Room 1", notes: null, termination: { type: "occurrenceCount", occurrenceCount: 3 } });
  });
  it("uses every material field in the preview fingerprint", () => {
    const original = buildRecurrenceDefinition(values);
    const changed = buildRecurrenceDefinition({ ...values, startTime: "11:00", endTime: "12:00" });
    expect(recurrenceDefinitionFingerprint(original)).not.toBe(recurrenceDefinitionFingerprint(changed));
  });
  it("is stable across set ordering", () => {
    const first = buildRecurrenceDefinition(values);
    const second = buildRecurrenceDefinition({ ...values, weekdays: [1, 5], teacherMembershipIds: [...values.teacherMembershipIds].reverse() });
    expect(recurrenceDefinitionFingerprint(first)).toBe(recurrenceDefinitionFingerprint(second));
  });
});
