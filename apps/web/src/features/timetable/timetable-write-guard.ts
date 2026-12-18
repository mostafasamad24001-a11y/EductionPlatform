import type { TimetableManageGate } from "./timetable-manage-gate";

export class TimetableWriteUnavailableError extends Error {
  readonly code = "TIMETABLE_WRITE_UNAVAILABLE";
  constructor() {
    super("Timetable management is unavailable. Permission or scope may have changed.");
    this.name = "TimetableWriteUnavailableError";
  }
}

export function assertTimetableWriteReady(gate: TimetableManageGate): void {
  if (!gate.ready || !gate.institutionId || !gate.institutionMembershipId || !gate.applicationUserId) {
    throw new TimetableWriteUnavailableError();
  }
}
