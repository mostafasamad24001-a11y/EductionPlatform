import type { TimetableManageGate } from "../timetable-manage-gate";

export const recurrenceKeys = {
  /** Family root — used for broad invalidation and realtime freshness. */
  all: ["recurrences"] as const,
  list: (gate: TimetableManageGate, limit: number, offset: number) => [
    "recurrences", "list", gate.applicationUserId, gate.institutionMembershipId,
    gate.institutionId, limit, offset,
  ] as const,
  detail: (gate: TimetableManageGate, id: string) => [
    "recurrences", "detail", gate.applicationUserId, gate.institutionMembershipId,
    gate.institutionId, id,
  ] as const,
};

export function invalidateRecurrenceAfterWrite(
  client: { invalidateQueries: (options: { predicate: (query: { queryKey: readonly unknown[] }) => boolean }) => Promise<unknown> },
  gate: TimetableManageGate,
) {
  void client.invalidateQueries({ predicate: (query) => {
    const key = query.queryKey;
    return Array.isArray(key) && key[0] === "recurrences" && key[2] === gate.applicationUserId &&
      key[3] === gate.institutionMembershipId && key[4] === gate.institutionId;
  } });
}
