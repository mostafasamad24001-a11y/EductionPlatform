import type { ListAttendanceRosterQuery, ListMyAttendanceQuery } from "@education-template/shared";
import type { useAttendanceGate } from "./attendance-gate";

type Gate = ReturnType<typeof useAttendanceGate>;
const scope = (gate: Gate) => [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId] as const;

export const attendanceKeys = {
  all: ["attendance"] as const,
  roster: (gate: Gate, sessionId: string, query: ListAttendanceRosterQuery) =>
    ["attendance", "roster", ...scope(gate), sessionId, query] as const,
  own: (gate: Gate, query: ListMyAttendanceQuery) =>
    ["attendance", "own", ...scope(gate), query] as const,
};
