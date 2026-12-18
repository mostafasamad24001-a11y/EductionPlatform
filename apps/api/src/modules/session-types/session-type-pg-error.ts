import { getPostgresError, mapPgError } from "../../lib/errors/map-pg-error.js";
import { SessionTypeCodeDuplicateError, SessionTypeNameDuplicateError } from "./session-type-errors.js";

export function mapSessionTypePgError(error: unknown): never {
  const postgresError = getPostgresError(error);
  if (postgresError?.code === "23505") {
    const constraint = postgresError.constraint_name;
    if (constraint === "session_types_name_ci_unique") throw new SessionTypeNameDuplicateError();
    if (constraint === "session_types_code_ci_unique") throw new SessionTypeCodeDuplicateError();
  }
  return mapPgError(error);
}
