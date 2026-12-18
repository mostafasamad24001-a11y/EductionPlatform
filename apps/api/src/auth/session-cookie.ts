import type { FastifyReply } from "fastify";
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  AUTH_CSRF_COOKIE_NAME,
  AUTH_CSRF_HEADER_NAME,
  AUTH_REFRESH_COOKIE_NAME,
  AUTH_REFRESH_COOKIE_PATH,
} from "@education-template/shared";

/**
 * Session cookie helpers (PHASE 2 PROMPT 5).
 *
 * - Refresh cookie: HttpOnly, path-scoped to the auth lifecycle routes,
 *   Secure in production, SameSite=Lax, rotated on every refresh.
 * - CSRF cookie: readable by the client (double-submit), same lifetime,
 *   echoed in the X-CSRF-Token header on every cookie-bearing mutation.
 */

export { AUTH_CSRF_COOKIE_NAME, AUTH_CSRF_HEADER_NAME, AUTH_REFRESH_COOKIE_NAME };

/** Cookie attributes shared by both session cookies. */
interface SessionCookieBase {
  secure: boolean;
  maxAgeSeconds: number;
  sameSite?: "lax" | "none";
}

export function isCapacitorOrigin(origin: string | undefined): boolean {
  return origin === "capacitor://localhost" || origin === "https://localhost";
}

/**
 * Native origin affects only transport-cookie attributes. It never grants
 * identity, tenant, role, or authorization access.
 */
export function sessionCookiePolicy(
  origin: string | undefined,
  secureCookies: boolean,
): Pick<SessionCookieBase, "secure" | "sameSite"> {
  const native = isCapacitorOrigin(origin);
  return {
    secure: secureCookies || native,
    sameSite: native ? "none" : "lax",
  };
}

export function newCsrfToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Issue both cookies after a successful login or rotation. */
export function setSessionCookies(
  reply: FastifyReply,
  options: { refreshToken: string; csrfToken: string } & SessionCookieBase,
): void {
  const {
    refreshToken,
    csrfToken,
    secure,
    maxAgeSeconds,
    sameSite = "lax",
  } = options;

  reply.setCookie(AUTH_REFRESH_COOKIE_NAME, refreshToken, {
    path: AUTH_REFRESH_COOKIE_PATH,
    httpOnly: true,
    sameSite,
    secure,
    maxAge: maxAgeSeconds,
  });

  reply.setCookie(AUTH_CSRF_COOKIE_NAME, csrfToken, {
    path: "/",
    httpOnly: false,
    sameSite,
    secure,
    maxAge: maxAgeSeconds,
  });
}

/** Remove both cookies (logout). Attribute values must match issuance. */
export function clearSessionCookies(
  reply: FastifyReply,
  options: { secure: boolean; sameSite?: "lax" | "none" },
): void {
  const sameSite = options.sameSite ?? "lax";
  reply.clearCookie(AUTH_REFRESH_COOKIE_NAME, {
    path: AUTH_REFRESH_COOKIE_PATH,
    httpOnly: true,
    sameSite,
    secure: options.secure,
  });
  reply.clearCookie(AUTH_CSRF_COOKIE_NAME, {
    path: "/",
    httpOnly: false,
    sameSite,
    secure: options.secure,
  });
}

/**
 * Constant-time comparison of the CSRF cookie against the request header.
 * Both sides must be non-empty; a missing header is always a mismatch.
 */
export function csrfMatches(cookieValue: string | undefined, headerValue: string | undefined): boolean {
  if (!cookieValue || !headerValue) {
    return false;
  }
  const cookie = Buffer.from(cookieValue);
  const header = Buffer.from(headerValue);
  if (cookie.length !== header.length) {
    return false;
  }
  return timingSafeEqual(cookie, header);
}
