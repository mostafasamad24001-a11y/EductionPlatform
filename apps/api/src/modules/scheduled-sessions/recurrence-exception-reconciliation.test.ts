import { describe, expect, it } from "vitest";
import { classifyRecurrenceState } from "./recurrence-exception-reconciliation.js";
import type { RuleRow } from "./recurrence.repository.js";
import type { ScheduledSessionRecord } from "./scheduled-session.repository.js";

const rule: RuleRow = { id: "rule", institutionId: "inst", subjectOfferingId: "offer", idempotencyKey: "key", frequency: "weekly", intervalWeeks: 1, startsOn: "2026-09-07", endsOn: null, occurrenceCount: 1, startTime: "09:00:00", endTime: "10:00:00", location: null, notes: null, roomId: null, sessionTypeId: null, generatedOccurrenceCount: 1, generatedAt: new Date(0), createdAt: new Date(0) };
const session: ScheduledSessionRecord = { id: "session", institutionId: "inst", subjectOfferingId: "offer", date: "2026-09-07", startTime: "09:00", endTime: "10:00", roomId: null, sessionTypeId: null, recurrenceRuleId: "rule", recurrenceOccurrenceDate: "2026-09-07", location: null, notes: null, status: "scheduled", createdAt: new Date(0), updatedAt: new Date(0) };

describe("recurrence exception source-of-truth classification", () => {
  it("classifies baseline as normal and cancelled first", () => {
    expect(classifyRecurrenceState(session, [], rule, [])).toBeNull();
    expect(classifyRecurrenceState({ ...session, status: "cancelled", date: "2026-09-08" }, [], rule, [])).toBe("cancelled");
  });
  it("gives reschedule precedence over metadata modification", () => expect(classifyRecurrenceState({ ...session, date: "2026-09-08", notes: "changed" }, [], rule, [])).toBe("rescheduled"));
  it("detects teacher, room, type, location, and notes modifications", () => {
    expect(classifyRecurrenceState(session, ["teacher"], rule, [])).toBe("modified");
    expect(classifyRecurrenceState({ ...session, roomId: "room" }, [], rule, [])).toBe("modified");
    expect(classifyRecurrenceState({ ...session, sessionTypeId: "type" }, [], rule, [])).toBe("modified");
    expect(classifyRecurrenceState({ ...session, location: "Lab" }, [], rule, [])).toBe("modified");
    expect(classifyRecurrenceState({ ...session, notes: "Note" }, [], rule, [])).toBe("modified");
  });
});
