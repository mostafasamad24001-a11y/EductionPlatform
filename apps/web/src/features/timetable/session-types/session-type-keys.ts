import type { ListSessionTypesQuery } from "@education-template/shared";
import type { TimetableManageGate } from "../timetable-manage-gate";

export const sessionTypeKeys = {
  list: (gate: TimetableManageGate, query: ListSessionTypesQuery) => [
    "session-types", "list", gate.applicationUserId, gate.institutionMembershipId,
    gate.institutionId, query,
  ] as const,
  detail: (gate: TimetableManageGate, id: string) => [
    "session-types", "detail", gate.applicationUserId, gate.institutionMembershipId,
    gate.institutionId, id,
  ] as const,
};
