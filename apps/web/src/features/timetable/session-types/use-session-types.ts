import { useQuery } from "@tanstack/react-query";
import type { ListSessionTypesQuery, SessionTypeResponse } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useTimetableManageGate } from "../timetable-manage-gate";
import { sessionTypeKeys } from "./session-type-keys";

export interface SessionTypeListData {
  sessionTypes: SessionTypeResponse[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

export function useSessionTypes(query: ListSessionTypesQuery) {
  const gate = useTimetableManageGate();
  return useQuery({
    queryKey: sessionTypeKeys.list(gate, query),
    enabled: gate.ready,
    queryFn: ({ signal }) => tenantApiClient<SessionTypeListData>(
      `/session-types?${new URLSearchParams(Object.entries(query)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)])).toString()}`,
      gate.institutionId!,
      { method: "GET", signal },
    ),
  });
}
