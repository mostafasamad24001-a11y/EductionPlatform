import type { ListRoomsQuery } from "@education-template/shared";
import type { TimetableManageGate } from "../timetable-manage-gate";

export const roomKeys = {
  list: (gate: TimetableManageGate, query: ListRoomsQuery) => ["rooms", "list", gate.applicationUserId,
    gate.institutionMembershipId, gate.institutionId, query] as const,
  detail: (gate: TimetableManageGate, id: string) => ["rooms", "detail", gate.applicationUserId,
    gate.institutionMembershipId, gate.institutionId, id] as const,
};
