import type { CreateRoomRequest, RoomResponse, UpdateRoomRequest } from "@education-template/shared";
const optional = (value: string) => value.trim() || null;
export function roomCreatePayload(value: { name: string; code: string; building: string; floor: string }): CreateRoomRequest {
  return { name: value.name.trim(), code: optional(value.code), building: optional(value.building), floor: optional(value.floor) };
}
export function roomUpdatePayload(room: RoomResponse, value: { name: string; code: string; building: string; floor: string }): UpdateRoomRequest {
  const next = roomCreatePayload(value); const patch: UpdateRoomRequest = {};
  if (next.name !== room.name) patch.name = next.name;
  if (next.code !== room.code) patch.code = next.code;
  if (next.building !== room.building) patch.building = next.building;
  if (next.floor !== room.floor) patch.floor = next.floor;
  return patch;
}
