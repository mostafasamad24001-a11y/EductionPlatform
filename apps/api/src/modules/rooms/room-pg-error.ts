import { getPostgresError, mapPgError } from "../../lib/errors/map-pg-error.js";
import { RoomCodeDuplicateError, RoomNameDuplicateError } from "./room-errors.js";

export function mapRoomPgError(error: unknown): never {
  const postgresError = getPostgresError(error);
  if (postgresError?.code === "23505") {
    const constraint = postgresError.constraint_name;
    if (constraint === "rooms_name_ci_unique") throw new RoomNameDuplicateError();
    if (constraint === "rooms_code_ci_unique") throw new RoomCodeDuplicateError();
  }
  return mapPgError(error);
}
