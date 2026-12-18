import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateSessionTypeRequest, SessionTypeResponse, UpdateSessionTypeRequest } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useTimetableManageGate } from "../timetable-manage-gate";
import { assertTimetableWriteReady } from "../timetable-write-guard";
import { invalidateTimetableAfterWrite } from "../use-scheduled-session-mutations";
import { invalidateRecurrenceAfterWrite } from "../recurrences/recurrence-keys";

export function useSessionTypeMutations() {
  const gate = useTimetableManageGate();
  const client = useQueryClient();
  const invalidate = () => {
    void client.invalidateQueries({ predicate: (query) => {
      const key = query.queryKey;
      return Array.isArray(key) && key[0] === "session-types" &&
        key[2] === gate.applicationUserId && key[3] === gate.institutionMembershipId &&
        key[4] === gate.institutionId;
    } });
    invalidateTimetableAfterWrite(client, gate);
    invalidateRecurrenceAfterWrite(client, gate);
  };
  const create = useMutation({
    mutationFn: (input: CreateSessionTypeRequest) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient<SessionTypeResponse>("/session-types", gate.institutionId!, { method: "POST", body: input });
    },
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateSessionTypeRequest }) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient<SessionTypeResponse>(`/session-types/${id}`, gate.institutionId!, { method: "PATCH", body: input });
    },
    onSuccess: invalidate,
  });
  return { create, update };
}
