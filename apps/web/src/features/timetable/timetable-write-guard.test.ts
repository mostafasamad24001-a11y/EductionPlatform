import { describe, expect, it } from "vitest";
import { assertTimetableWriteReady, TimetableWriteUnavailableError } from "./timetable-write-guard";
import type { TimetableManageGate } from "./timetable-manage-gate";

const ready: TimetableManageGate = { institutionId: "i", institutionMembershipId: "m", applicationUserId: "u", manageScope: true, enabled: true, canManage: true, ready: true };

describe("timetable write guard", () => {
  it("allows a complete current manage scope", () => expect(() => assertTimetableWriteReady(ready)).not.toThrow());
  it.each(["ready", "institutionId", "institutionMembershipId", "applicationUserId"] as const)("fails closed when %s is lost", (field) => {
    expect(() => assertTimetableWriteReady({ ...ready, [field]: field === "ready" ? false : null })).toThrow(TimetableWriteUnavailableError);
  });
});
