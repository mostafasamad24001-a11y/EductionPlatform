import { useQuery } from "@tanstack/react-query";
import type { ListRoomsQuery, RoomResponse } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useTimetableManageGate } from "../timetable-manage-gate";
import { roomKeys } from "./room-keys";

export interface RoomListData { rooms: RoomResponse[]; limit: number; offset: number; hasMore: boolean }
export function useRooms(query: ListRoomsQuery) {
  const gate = useTimetableManageGate();
  return useQuery({ queryKey: roomKeys.list(gate, query), enabled: gate.ready,
    queryFn: ({ signal }) => tenantApiClient<RoomListData>(`/rooms?${new URLSearchParams(Object.entries(query)
      .filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString()}`,
      gate.institutionId!, { method: "GET", signal }) });
}
