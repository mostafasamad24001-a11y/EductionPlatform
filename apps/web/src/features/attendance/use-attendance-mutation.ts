import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UpdateAttendanceRequest, UpdateAttendanceResponse } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAttendanceGate } from "./attendance-gate";

export class AttendanceWriteUnavailableError extends Error {
  constructor() { super("Attendance write is unavailable"); this.name = "AttendanceWriteUnavailableError"; }
}

export function useAttendanceMutation(sessionId: string) {
  const gate = useAttendanceGate();
  const queryClient = useQueryClient();
  return useMutation<UpdateAttendanceResponse, Error, UpdateAttendanceRequest>({
    mutationFn: (input) => {
      if (!gate.canRecord || !gate.applicationUserId || !gate.institutionMembershipId || !gate.institutionId) {
        throw new AttendanceWriteUnavailableError();
      }
      return tenantApiClient<UpdateAttendanceResponse>(`/scheduled-sessions/${sessionId}/attendance`,
        gate.institutionId, { method: "PATCH", body: input });
    },
    onSuccess: () => {
      const prefix = [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId];
      void queryClient.invalidateQueries({ predicate: ({ queryKey: key }) => Array.isArray(key) &&
        key[0] === "attendance" && key[1] === "roster" && key[2] === prefix[0] && key[3] === prefix[1] &&
        key[4] === prefix[2] && key[5] === sessionId });
      void queryClient.invalidateQueries({ predicate: ({ queryKey: key }) => Array.isArray(key) &&
        key[0] === "attendance" && key[1] === "own" && key[2] === prefix[0] && key[3] === prefix[1] && key[4] === prefix[2] });
    },
  });
}
