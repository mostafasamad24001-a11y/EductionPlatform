import type { FastifyRequest, FastifyReply } from "fastify";
import { parseBearerToken } from "../auth/bearer-parse.js";
import { assertLoopback } from "../auth/loopback.js";
import { resolveApplicationUser } from "../identity/resolve-user.js";
import type { ResolvedApplicationUser } from "../identity/resolve-user.js";
import { AppError } from "../lib/errors/app-errors.js";
import {
  assumeRestrictedDatabaseRole,
  applyVerifiedDatabaseClaims,
  type VerifiedDatabaseClaims,
} from "@education-template/database";
import {
  beginRequestDatabaseTransaction,
  isRequestDatabaseLifecycleEnabled,
} from "../lib/db/request-db-lifecycle.js";
import { getDb } from "../lib/db/database.js";

/**
 * Authenticated identity context attached to request.auth.
 *
 * Build 1.3A contains ONLY authenticated identity.
 * Tenant context (institution, membership, roles, permissions) is added in Build 1.3B/1.3C.
 */
export interface AuthenticatedIdentity {
  user: ResolvedApplicationUser;
}

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthenticatedIdentity;
  }
}

/**
 * requireIdentity — Fastify preHandler for authenticated routes.
 *
 * Responsibilities ONLY:
 * 1. Parse bearer token from Authorization header.
 * 2. Verify it through the explicitly configured server AuthProvider.
 * 3. Resolve the provider subject only through the canonical application-user
 *    mapping (never by email or by assuming subject === application user ID).
 * 4. Enforce application account status.
 * 5. Attach the canonical application identity to request.auth.
 *
 * Error propagation:
 * - All AppError instances are thrown directly.
 * - The central Fastify setErrorHandler in app.ts converts them to the
 *   shared API error envelope { success: false, error: { code, message } }.
 * - No local error serialization.
 *
 * Does NOT:
 * - Read X-Institution-Id
 * - Resolve membership
 * - Resolve roles or permissions
 * - Check platform administrator
 * - Create or link users
 */
export async function requireIdentity(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  const provider = request.server.authProvider;
  if (!provider) {
    throw new AppError("Server configuration error", "INTERNAL_ERROR", 500);
  }

  if (provider.mode === "local") {
    await assertLoopback(request, _reply);
  }
  const token = parseBearerToken(request.headers.authorization);
  const identity = await provider.verifyAccessToken(token);
  if (isRequestDatabaseLifecycleEnabled()) {
    await beginRequestDatabaseTransaction(request);
    const claims: VerifiedDatabaseClaims = {
      sub: identity.subject,
      role: "authenticated",
      ...(identity.email ? { email: identity.email } : {}),
    };
    await applyVerifiedDatabaseClaims(
      getDb() as Parameters<typeof applyVerifiedDatabaseClaims>[0],
      claims,
    );
    await assumeRestrictedDatabaseRole(
      getDb() as Parameters<typeof assumeRestrictedDatabaseRole>[0],
    );
  }
  const user = await resolveApplicationUser(identity.subject);
  request.auth = { user };
}
