import { ConflictError, NotFoundError } from "../../lib/errors/app-errors.js";

export class RoomNotFoundError extends NotFoundError {
  constructor() { super("Room not found", "ROOM_NOT_FOUND"); this.name = "RoomNotFoundError"; }
}
export class RoomArchivedError extends ConflictError {
  constructor() { super("Room is archived and cannot be scheduled", "ROOM_ARCHIVED"); this.name = "RoomArchivedError"; }
}
export class RoomNameDuplicateError extends ConflictError {
  constructor() { super("A room with this name already exists", "ROOM_NAME_DUPLICATE"); this.name = "RoomNameDuplicateError"; }
}
export class RoomCodeDuplicateError extends ConflictError {
  constructor() { super("A room with this code already exists", "ROOM_CODE_DUPLICATE"); this.name = "RoomCodeDuplicateError"; }
}
