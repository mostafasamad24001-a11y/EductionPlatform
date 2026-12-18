import type { FastifyRequest, FastifyReply } from "fastify";
import {
  resolveMembershipAuthorization,
  type AuthorizationContext,
} from "./authorization-context.js";

declare module "fastify" {
  interface FastifyRequest {
    authorization: AuthorizationContext;
  }
}

/**
 * requireAuthorization — Fastify preHandler for RBAC-protected routes.
 *
 * Assumes requireIdentity + requireTenant have already succeeded
 * (request.auth and request.tenant exist with valid data).
 *
 * Responsibilities ONLY:
 * 1. Confirm requireIdentity and requireTenant contexts exist (fail safely)
 * 2. Resolve current membership roles and permissions from DB
 * 3. Attach typed AuthorizationContext to request.authorization
 *
 * Error propagation:
 * - Throws Error if called out of pipeline order (programming error).
 * - DB errors propagate naturally through the central error handler.
 *
 * Does NOT:
 * - Verify JWT again
 * - Check individual permissions (use requirePermission for that)
 * - Cache authorization data
 * - Query platform_administrators
 * - Trust JWT claims
 */
export async function requireAuthorization(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  // 1. Confirm identity context exists
  if (!request.auth) {
    throw new Error(
      "requireAuthorization called without requireIdentity — " +
        "preHandler order must be [requireIdentity, requireTenant, requireAuthorization]",
    );
  }

  // 2. Confirm tenant context exists
  if (!request.tenant) {
    throw new Error(
      "requireAuthorization called without requireTenant — " +
        "preHandler order must be [requireIdentity, requireTenant, requireAuthorization]",
    );
  }

  // 3. Resolve current membership roles and permissions (fresh from DB)
  const authorization = await resolveMembershipAuthorization(
    request.tenant.membership.id,
  );

  // 4. Attach to request
  request.authorization = authorization;
}
