import type { FastifyRequest, FastifyReply } from "fastify";
import { parseInstitutionId, resolveTenantContext } from "./tenant-context.js";
import type { TenantContext } from "./tenant-context.js";

declare module "fastify" {
  interface FastifyRequest {
    tenant: TenantContext;
  }
}

/**
 * requireTenant — Fastify preHandler for tenant-scoped routes.
 *
 * Assumes requireIdentity has already succeeded (request.auth exists).
 *
 * Responsibilities ONLY:
 * 1. Confirm requireIdentity context exists (fail safely if missing)
 * 2. Parse X-Institution-Id header
 * 3. Resolve institution + membership via single joined query
 * 4. Validate institution status (active)
 * 5. Validate membership status (active)
 * 6. Attach typed TenantContext to request.tenant
 *
 * Error propagation:
 * - All AppError instances are thrown directly.
 * - The central Fastify setErrorHandler in app.ts converts them to the
 *   shared API error envelope { success: false, error: { code, message } }.
 * - No local error serialization.
 *
 * Does NOT:
 * - Verify JWT again
 * - Query roles or permissions
 * - Query platform_administrators
 * - Cache authorization
 * - Modify membership or institution
 * - Create institution
 * - Switch server-side institution session
 */
export async function requireTenant(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  // 1. Confirm identity context exists
  if (!request.auth) {
    throw new Error(
      "requireTenant called without requireIdentity — " +
        "preHandler order must be [requireIdentity, requireTenant]",
    );
  }

  // 2. Parse X-Institution-Id
  const institutionIdHeader = request.headers["x-institution-id"];
  const institutionId = parseInstitutionId(
    Array.isArray(institutionIdHeader)
      ? institutionIdHeader[0]
      : institutionIdHeader,
  );

  // 3–5. Resolve + validate institution + membership
  const tenantContext = await resolveTenantContext(
    request.auth.user.applicationUserId,
    institutionId,
  );

  // 6. Attach to request
  request.tenant = tenantContext;
}
