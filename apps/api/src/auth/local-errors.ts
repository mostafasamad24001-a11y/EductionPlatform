import { AppError } from "../lib/errors/app-errors.js";

/**
 * Error thrown when authentication is required but no token is provided.
 */
export class AuthMissingTokenError extends AppError {
  constructor() {
    super("Authentication required", "AUTH_MISSING_TOKEN", 401);
    this.name = "AuthMissingTokenError";
  }
}

/**
 * Error thrown when the provided authentication token is invalid.
 */
export class AuthInvalidTokenError extends AppError {
  constructor(message = "Invalid authentication token") {
    super(message, "AUTH_INVALID_TOKEN", 401);
    this.name = "AuthInvalidTokenError";
  }
}

/**
 * Error thrown when the authentication token has expired.
 */
export class AuthTokenExpiredError extends AppError {
  constructor() {
    super("Authentication token has expired", "AUTH_TOKEN_EXPIRED", 401);
    this.name = "AuthTokenExpiredError";
  }
}

/**
 * Error thrown when the local auth mode is not enabled.
 * Fails closed: local auth is only available when AUTH_MODE=local.
 */
export class AuthLocalModeError extends AppError {
  constructor() {
    super(
      "Local authentication mode is not enabled. Set AUTH_MODE=local for local development auth.",
      "AUTH_LOCAL_MODE_NOT_ENABLED",
      403,
    );
    this.name = "AuthLocalModeError";
  }
}

/**
 * Error thrown when an email is not in the persona allowlist.
 */
export class AuthPersonaNotAllowedError extends AppError {
  constructor(email: string) {
    super(
      `Email "${email}" is not in the local persona allowlist.`,
      "AUTH_PERSONA_NOT_ALLOWED",
      403,
    );
    this.name = "AuthPersonaNotAllowedError";
  }
}

/**
 * Error thrown when attempting to use local auth in production/remote mode.
 * Fails closed for security.
 */
export class AuthLocalInProductionError extends AppError {
  constructor() {
    super(
      "Local authentication is not available in production mode. Use AUTH_MODE=supabase or AUTH_MODE=none.",
      "AUTH_LOCAL_IN_PRODUCTION",
      403,
    );
    this.name = "AuthLocalInProductionError";
  }
}
/**
 * Error thrown when a local authentication route is called from a
 * non-loopback address. Local development auth must never be reachable
 * off the developer machine.
 */
export class AuthLocalNonLoopbackError extends AppError {
  constructor() {
    super(
      "Local authentication is only available on loopback connections.",
      "AUTH_LOCAL_LOOPBACK_REQUIRED",
      403,
    );
    this.name = "AuthLocalNonLoopbackError";
  }
}
