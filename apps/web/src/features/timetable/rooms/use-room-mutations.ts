import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateRoomRequest, RoomResponse, UpdateRoomRequest } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useTimetableManageGate } from "../timetable-manage-gate";
import { assertTimetableWriteReady } from "../timetable-write-guard";
import { invalidateTimetableAfterWrite } from "../use-scheduled-session-mutations";

export function useRoomMutations() {
  const gate = useTimetableManageGate(); const client = useQueryClient();
  const invalidate = () => { void client.invalidateQueries({ predicate: (query) => Array.isArray(query.queryKey) &&
    query.queryKey[0] === "rooms" && query.queryKey[2] === gate.applicationUserId &&
    query.queryKey[3] === gate.institutionMembershipId && query.queryKey[4] === gate.institutionId });
    invalidateTimetableAfterWrite(client, gate); };
  const create = useMutation({ mutationFn: (input: CreateRoomRequest) => { assertTimetableWriteReady(gate);
    return tenantApiClient<RoomResponse>("/rooms", gate.institutionId!, { method: "POST", body: input }); }, onSuccess: invalidate });
  const update = useMutation({ mutationFn: ({ id, input }: { id: string; input: UpdateRoomRequest }) => {
    assertTimetableWriteReady(gate); return tenantApiClient<RoomResponse>(`/rooms/${id}`, gate.institutionId!,
      { method: "PATCH", body: input }); }, onSuccess: invalidate });
  return { create, update };
}
