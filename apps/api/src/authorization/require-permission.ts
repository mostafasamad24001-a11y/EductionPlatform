import type { FastifyRequest, FastifyReply } from "fastify";
import type { PermissionKey } from "@education-template/shared";
import {
  AuthorizationContextRequiredError,
  PermissionDeniedError,
} from "../lib/errors/app-errors.js";

/**
 * requirePermission — Fastify preHandler for permission-based RBAC checks.
 *
 * Assumes requireAuthorization has already succeeded
 * (request.authorization exists with resolved roles and permissions).
 *
 * Responsibilities ONLY:
 * 1. Confirm authorization context exists (fail safely)
 * 2. Check if the required permission is in the resolved permission set
 * 3. Return 403 PERMISSION_DENIED if missing
 *
 * Does NOT:
 * - Query the database
 * - Inspect JWT claims
 * - Check platform admin status
 * - Use role-name shortcuts
 * - Cache anything
 *
 * @param permission - The required permission key (type-safe PermissionKey)
 * @returns Fastify preHandler function
 */
export function requirePermission(
  permission: PermissionKey,
): (request: FastifyRequest, reply: FastifyReply) => Promise<void> {
  return async function requirePermissionHandler(
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> {
    // 1. Confirm authorization context exists
    if (!request.authorization) {
      throw new AuthorizationContextRequiredError();
    }

    // 2. Check permission
    if (!request.authorization.permissions.has(permission)) {
      throw new PermissionDeniedError();
    }
  };
}
