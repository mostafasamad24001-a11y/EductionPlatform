/**
 * Local development auth session state (VITE_AUTH_MODE=local).
 *
 * MEMORY ONLY. The access token issued by POST /api/v1/auth/local/login lives
 * in a module-scoped variable and is discarded on every page load; the
 * durable credential is the HttpOnly rotating refresh cookie owned by
 * Fastify. On boot the auth adapter calls refreshSessionOnce() (see
 * ./session-refresh) to obtain a fresh access token from that cookie.
 *
 * This module has ZERO imports to keep it dependency-free and cycle-free
 * (supabase.ts, session-refresh.ts and auth-adapter.tsx all import it).
 *
 * Security notes:
 * - No token ever touches localStorage, sessionStorage, a URL or a log line.
 * - XSS can still read the in-memory token; that is accepted, but the
 *   refresh token itself is never exposed to JavaScript at all.
 */

/** Minimal identity snapshot paired with the local access token. */
export interface LocalStoredUser {
  /** Persona UUID (application_users.id / auth_user_id in local mode). */
  id: string;
  /** Persona email. */
  email: string;
}

let accessToken: string | null = null;
let storedUser: LocalStoredUser | null = null;

/** Current local access token, or null when unauthenticated. */
export function readLocalToken(): string | null {
  return accessToken;
}

/** Current local identity snapshot, or null when unauthenticated. */
export function readLocalStoredUser(): LocalStoredUser | null {
  return storedUser;
}

/**
 * Store only the access token (used by the single-flight refresh path,
 * which has not resolved an identity snapshot yet).
 */
export function writeLocalToken(token: string): void {
  accessToken = token;
}

/** Persist a freshly issued local session (login or cookie restore). */
export function writeLocalSession(
  token: string,
  user: LocalStoredUser,
): void {
  accessToken = token;
  storedUser = user;
}

/** Remove the local session (logout or rejected token). */
export function clearLocalSession(): void {
  accessToken = null;
  storedUser = null;
}
