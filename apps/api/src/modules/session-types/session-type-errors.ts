import { ConflictError, NotFoundError } from "../../lib/errors/app-errors.js";

export class SessionTypeNotFoundError extends NotFoundError {
  constructor() { super("Session type not found", "SESSION_TYPE_NOT_FOUND"); this.name = "SessionTypeNotFoundError"; }
}
export class SessionTypeArchivedError extends ConflictError {
  constructor() { super("Session type is archived and cannot be scheduled", "SESSION_TYPE_ARCHIVED"); this.name = "SessionTypeArchivedError"; }
}
export class SessionTypeNameDuplicateError extends ConflictError {
  constructor() { super("A session type with this name already exists", "SESSION_TYPE_NAME_DUPLICATE"); this.name = "SessionTypeNameDuplicateError"; }
}
export class SessionTypeCodeDuplicateError extends ConflictError {
  constructor() { super("A session type with this code already exists", "SESSION_TYPE_CODE_DUPLICATE"); this.name = "SessionTypeCodeDuplicateError"; }
}
