import { useQuery } from "@tanstack/react-query";
import type { ListMyAttendanceQuery, MyAttendanceResponse } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAttendanceGate } from "./attendance-gate";
import { attendanceKeys } from "./attendance-keys";

export function useMyAttendance(query: ListMyAttendanceQuery) {
  const gate = useAttendanceGate();
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined)
    .map(([key, value]) => [key, String(value)]));
  return useQuery({ queryKey: attendanceKeys.own(gate, query), enabled: gate.canReadOwn,
    queryFn: ({ signal }) => tenantApiClient<MyAttendanceResponse>(`/me/attendance?${params}`, gate.institutionId!, { signal }) });
}
