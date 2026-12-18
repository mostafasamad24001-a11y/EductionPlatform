import { AppError } from "../lib/errors/app-errors.js";

/**
 * Refresh-session lifecycle errors (PHASE 2 PROMPT 5).
 *
 * Both are deliberately coarse: a missing, expired, unknown or replayed
 * refresh token all resolve to SESSION_EXPIRED so the client learns only
 * "log in again" and never learns whether a guess was merely unknown or an
 * actual replay detection.
 */

/** No usable refresh session — the client must authenticate again. */
export class SessionExpiredError extends AppError {
  constructor(message = "Session expired") {
    super(message, "SESSION_EXPIRED", 401);
    this.name = "SessionExpiredError";
  }
}

/** The CSRF cookie/header pair did not match on a cookie-bearing mutation. */
export class CsrfInvalidError extends AppError {
  constructor() {
    super("CSRF validation failed", "CSRF_INVALID", 403);
    this.name = "CsrfInvalidError";
  }
}
