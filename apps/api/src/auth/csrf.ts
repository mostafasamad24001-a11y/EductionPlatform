import type { FastifyReply, FastifyRequest } from "fastify";
import {
  AUTH_CSRF_COOKIE_NAME,
  AUTH_CSRF_HEADER_NAME,
} from "@education-template/shared";
import { CsrfInvalidError } from "./session-errors.js";
import { csrfMatches } from "./session-cookie.js";

/**
 * CSRF double-submit guard (PHASE 2 PROMPT 5).
 *
 * The refresh cookie is ambient: the browser attaches it to any request that
 * matches the cookie scope, including cross-site form posts. A cookie that is
 * readable only by the client (the CSRF cookie) cannot be attached
 * automatically to a cross-site request that also has to echo its value in a
 * header, so a forged request fails closed.
 *
 * Applies to every cookie-bearing auth mutation (refresh, logout).
 */
export async function assertCsrfToken(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  const cookie = request.cookies?.[AUTH_CSRF_COOKIE_NAME];
  const header = request.headers[AUTH_CSRF_HEADER_NAME];
  const headerValue = Array.isArray(header) ? header[0] : header;

  if (!csrfMatches(cookie, headerValue)) {
    throw new CsrfInvalidError();
  }
}
