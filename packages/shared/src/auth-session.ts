/**
 * Canonical auth session contract shared by the API and the web client
 * (PHASE 2 PROMPT 5).
 *
 * Fastify owns login / refresh / logout. The access token is memory-only in
 * the browser; the rotating refresh token lives in an HttpOnly cookie. The
 * CSRF token is a readable cookie that the client echoes in a header
 * (double-submit) on every cookie-bearing auth mutation.
 *
 * Both apps must import these values — never re-declare the names locally.
 */

/** HttpOnly cookie carrying the rotating refresh token (server-only). */
export const AUTH_REFRESH_COOKIE_NAME = "edu_refresh";

/** Readable cookie carrying the CSRF token echoed by the client. */
export const AUTH_CSRF_COOKIE_NAME = "edu_csrf";

/** Request header the client must send with the CSRF cookie value. */
export const AUTH_CSRF_HEADER_NAME = "x-csrf-token";

/** Path the refresh cookie is scoped to — the auth lifecycle routes only. */
export const AUTH_REFRESH_COOKIE_PATH = "/api/v1/auth";

/** Access token lifetime issued by the session lifecycle (seconds). */
export const AUTH_ACCESS_TOKEN_TTL_SECONDS = 900;

/** Refresh token lifetime (seconds) — 7 days. */
export const AUTH_REFRESH_TOKEN_TTL_SECONDS = 604_800;

/**
 * Error codes that mean "the access token is gone or unusable". Only these
 * trigger a single-flight refresh in the API client. Everything else —
 * notably 403 (authorization), 429 (rate limit) and 5xx (server) — must
 * never trigger a refresh.
 */
export const REFRESHABLE_AUTH_ERROR_CODES: readonly string[] = [
  "AUTH_MISSING_TOKEN",
  "AUTH_INVALID_TOKEN",
  "AUTH_TOKEN_EXPIRED",
  "SESSION_EXPIRED",
];

/** Success payload of POST /api/v1/auth/refresh (and /login session issue). */
export interface AuthSessionData {
  /** Memory-only bearer token for subsequent API calls. */
  accessToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
  /** Authenticated subject (application_users.id). */
  userId: string;
  /** Authenticated email. */
  email: string;
  /** Authentication source discriminator. */
  source: string;
  /** In-memory double-submit value used only by the Capacitor cookie adapter. */
  csrfToken?: string;
}
