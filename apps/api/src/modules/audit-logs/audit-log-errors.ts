import { NotFoundError } from "../../lib/errors/app-errors.js";

export class AuditLogNotFoundError extends NotFoundError {
  constructor() {
    super("Audit log not found", "AUDIT_LOG_NOT_FOUND");
    this.name = "AuditLogNotFoundError";
  }
}
