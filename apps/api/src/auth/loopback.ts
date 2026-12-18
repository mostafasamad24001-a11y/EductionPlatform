import type { FastifyReply, FastifyRequest } from "fastify";
import { AuthLocalNonLoopbackError } from "./local-errors.js";

/**
 * Loopback gate for local development auth routes (AUTH_MODE=local).
 *
 * Shared by the local login/identity routes and the canonical
 * refresh/logout routes so both cannot drift apart.
 */

const LOOPBACK_V4 = /^127(\.\d{1,3}){3}$/;

/**
 * Loopback recognition for local auth routes. Accepts 127.0.0.0/8, ::1 and
 * the IPv4-mapped form ::ffff:127.0.0.1; everything else is rejected.
 */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) {
    return false;
  }
  const value = address.trim().toLowerCase();
  if (value === "localhost" || value === "::1" || value === "[::1]") {
    return true;
  }
  return LOOPBACK_V4.test(value.replace(/^::ffff:/, ""));
}

/** Fail closed for anything that is not a loopback caller (403). */
export async function assertLoopback(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  if (!isLoopbackAddress(request.ip)) {
    throw new AuthLocalNonLoopbackError();
  }
}
