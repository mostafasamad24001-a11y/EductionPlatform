import { useQuery } from "@tanstack/react-query";
import type { AttendanceRosterResponse, ListAttendanceRosterQuery } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAttendanceGate } from "./attendance-gate";
import { attendanceKeys } from "./attendance-keys";

export function useAttendanceRoster(sessionId: string, query: ListAttendanceRosterQuery) {
  const gate = useAttendanceGate();
  const params = new URLSearchParams({ limit: String(query.limit), offset: String(query.offset) });
  return useQuery({
    queryKey: attendanceKeys.roster(gate, sessionId, query), enabled: gate.canRecord && Boolean(sessionId),
    queryFn: ({ signal }) => tenantApiClient<AttendanceRosterResponse>(
      `/scheduled-sessions/${sessionId}/attendance?${params}`, gate.institutionId!,
      { signal },
    ),
  });
}
