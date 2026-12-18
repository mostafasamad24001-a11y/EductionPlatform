import { NotFoundError, ConflictError } from "../../lib/errors/app-errors.js";

// ---------------------------------------------------------------------------
// 404 — Announcement not-found errors
// ---------------------------------------------------------------------------

export class AnnouncementNotFoundError extends NotFoundError {
  constructor() {
    super("Announcement not found", "ANNOUNCEMENT_NOT_FOUND");
    this.name = "AnnouncementNotFoundError";
  }
}

// ---------------------------------------------------------------------------
// 409 — Announcement state / conflict errors
// ---------------------------------------------------------------------------

export class AnnouncementStateInvalidError extends ConflictError {
  constructor(message = "Announcement is in an invalid state for this operation") {
    super(message, "ANNOUNCEMENT_STATE_INVALID");
    this.name = "AnnouncementStateInvalidError";
  }
}
