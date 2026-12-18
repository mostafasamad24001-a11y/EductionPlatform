import { NotFoundError, ConflictError, BadRequestError } from "../../lib/errors/app-errors.js";

// ---------------------------------------------------------------------------
// Support V2 (Phase 8, Prompt 7) — canonical error codes.
//
// Anti-enumeration rule: a case the caller may not see (wrong tenant, peer's
// case, missing case) resolves to the SAME 404 SUPPORT_CASE_NOT_FOUND.
// Existence is never disclosed through status codes or messages.
// ---------------------------------------------------------------------------

/** 404 — case absent, wrong tenant, or not visible to this caller. */
export class SupportCaseNotFoundError extends NotFoundError {
  constructor() {
    super("Support case not found", "SUPPORT_CASE_NOT_FOUND");
    this.name = "SupportCaseNotFoundError";
  }
}

/** 409 — replies on a closed case are blocked until a staff reopen. */
export class SupportCaseClosedError extends ConflictError {
  constructor() {
    super("Support case is closed; reopen it before replying", "SUPPORT_CASE_CLOSED");
    this.name = "SupportCaseClosedError";
  }
}

/** 409 — action is not a valid transition from the current status. */
export class SupportInvalidTransitionError extends ConflictError {
  constructor(message = "Invalid support case status transition") {
    super(message, "SUPPORT_INVALID_TRANSITION");
    this.name = "SupportInvalidTransitionError";
  }
}

/** 409 — optimistic-concurrency guard: the case changed since it was read. */
export class SupportStaleVersionError extends ConflictError {
  constructor() {
    super("Support case changed since it was last read", "SUPPORT_STALE_VERSION");
    this.name = "SupportStaleVersionError";
  }
}

/** 400 — attachment reference fails prefix/ownership/metadata validation. */
export class SupportAttachmentInvalidError extends BadRequestError {
  constructor(message = "Support attachment reference is invalid") {
    super(message, "SUPPORT_ATTACHMENT_INVALID");
    this.name = "SupportAttachmentInvalidError";
  }
}

/** 404 — attachment row absent for this message (or not visible). */
export class SupportAttachmentNotFoundError extends NotFoundError {
  constructor() {
    super("Support attachment not found", "SUPPORT_ATTACHMENT_NOT_FOUND");
    this.name = "SupportAttachmentNotFoundError";
  }
}
