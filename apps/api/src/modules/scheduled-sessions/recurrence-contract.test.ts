import { describe, expect, it } from "vitest";
import { createRecurrenceResponseSchema, listRecurrenceRulesQuerySchema, recurrencePreviewResponseSchema } from "@education-template/shared";

describe("recurrence shared contracts", () => {
  it("freezes strict bounded list pagination", () => {
    expect(listRecurrenceRulesQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 });
    expect(listRecurrenceRulesQuerySchema.parse({ limit: "100", offset: "1" })).toEqual({ limit: 100, offset: 1 });
    expect(() => listRecurrenceRulesQuerySchema.parse({ limit: 101 })).toThrow();
    expect(() => listRecurrenceRulesQuerySchema.parse({ q: "x" })).toThrow();
  });
  it("requires every intended preview occurrence and exact canGenerate", () => {
    const clean = { occurrenceCount: 2, canGenerate: true, occurrences: [{ date: "2026-09-07", conflicts: [] }, { date: "2026-09-14", conflicts: [] }] };
    expect(recurrencePreviewResponseSchema.parse(clean)).toEqual(clean);
    expect(() => recurrencePreviewResponseSchema.parse({ ...clean, occurrenceCount: 1 })).toThrow();
    expect(() => recurrencePreviewResponseSchema.parse({ ...clean, canGenerate: false })).toThrow();
  });
  it("allows an idempotent replay with zero current session IDs", () => {
    const rule = { id: "11111111-1111-4111-8111-111111111111", subjectOfferingId: "22222222-2222-4222-8222-222222222222", subject: { id: "33333333-3333-4333-8333-333333333333", code: null, name: "Math" }, cohort: { id: "44444444-4444-4444-8444-444444444444", name: "A" }, term: { id: "55555555-5555-4555-8555-555555555555", name: "T1" }, academicYear: { id: "66666666-6666-4666-8666-666666666666", name: "2026" }, frequency: "weekly", intervalWeeks: 1, weekdays: [1], startsOn: "2026-09-07", termination: { type: "occurrenceCount", occurrenceCount: 1 }, startTime: "09:00", endTime: "10:00", roomId: null, room: null, sessionTypeId: null, sessionType: null, location: null, notes: null, generatedOccurrenceCount: 1, createdAt: "2026-08-30T00:00:00.000Z", generatedAt: "2026-08-30T00:00:00.000Z", teachers: [], occurrences: [] };
    expect(createRecurrenceResponseSchema.parse({ recurrenceRule: rule, scheduledSessionIds: [], generatedOccurrenceCount: 1, idempotentReplay: true }).scheduledSessionIds).toEqual([]);
  });
});
