import type { FastifyRequest, FastifyReply } from "fastify";
import {
  resolvePlatformAdministrator,
  type PlatformAdministratorContext,
} from "./platform-admin-context.js";

declare module "fastify" {
  interface FastifyRequest {
    platformAdmin: PlatformAdministratorContext;
  }
}

/**
 * requirePlatformAdmin — Fastify preHandler for platform-administrator-protected routes.
 *
 * Assumes requireIdentity has already succeeded (request.auth exists).
 *
 * Responsibilities ONLY:
 * 1. Confirm requireIdentity context exists (fail safely if missing)
 * 2. Resolve current platform administrator record from DB
 * 3. Validate current platform-admin status (active)
 * 4. Attach typed PlatformAdministratorContext to request.platformAdmin
 *
 * Error propagation:
 * - Throws Error if called out of pipeline order (programming error).
 * - DB errors propagate naturally through the central error handler.
 *
 * Does NOT:
 * - Call requireTenant
 * - Read X-Institution-Id
 * - Resolve tenant roles or permissions
 * - Bypass tenant filters
 * - Create admin state
 * - Cache admin state
 * - Trust JWT claims for platform-admin status
 */
export async function requirePlatformAdmin(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  // 1. Confirm identity context exists
  if (!request.auth) {
    throw new Error(
      "requirePlatformAdmin called without requireIdentity — " +
        "preHandler order must be [requireIdentity, requirePlatformAdmin]",
    );
  }

  // 2. Resolve current platform administrator status (fresh from DB)
  const platformAdmin = await resolvePlatformAdministrator(
    request.auth.user.applicationUserId,
  );

  // 3. Attach to request
  request.platformAdmin = platformAdmin;
}
