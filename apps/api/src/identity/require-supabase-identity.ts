import type { FastifyRequest, FastifyReply } from "fastify";
import { parseBearerToken } from "../auth/bearer-parse.js";
import { verifySupabaseAccessToken } from "../auth/jwt-verify.js";
import type { VerifiedSupabaseIdentity } from "../auth/jwt-verify.js";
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
 * Narrow verified external identity context for pre-link operations.
 *
 * Used specifically for account activation (/account/activate) where
 * the user may not yet have an application_users record linked to their
 * Supabase auth_user_id.
 *
 * Does NOT call resolveApplicationUser — the user may not exist yet.
 * Does NOT modify the requireIdentity pipeline — that remains frozen.
 */
export interface SupabaseIdentity {
  /** Supabase auth.users.id — verified JWT sub claim (UUID) */
  authUserId: string;
  /** User email — from verified JWT payload */
  email: string;
}

declare module "fastify" {
  interface FastifyRequest {
    supabaseIdentity: SupabaseIdentity;
  }
}

/**
 * requireSupabaseIdentity — Fastify preHandler for pre-link routes.
 *
 * Responsibilities ONLY:
 * 1. Parse bearer token from Authorization header
 * 2. Verify Supabase JWT (signature, expiry, issuer, audience)
 * 3. Attach narrow verified identity to request.supabaseIdentity
 *
 * Does NOT:
 * - Call resolveApplicationUser
 * - Attach to request.auth
 * - Weaken or modify requireIdentity
 * - Check application account status
 * - Resolve tenant, membership, or permissions
 *
 * Error propagation:
 * - Missing bearer → AUTH_MISSING_TOKEN (401)
 * - Invalid token → AUTH_INVALID_TOKEN (401)
 * - Expired token → AUTH_TOKEN_EXPIRED (401)
 */
export async function requireSupabaseIdentity(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  const supabaseUrl = process.env["SUPABASE_URL"];
  if (!supabaseUrl) {
    throw new Error(
      "requireSupabaseIdentity: SUPABASE_URL environment variable is not set",
    );
  }

  // 1. Parse bearer token (throws MissingTokenError or InvalidTokenError)
  const token = parseBearerToken(request.headers.authorization);

  // 2. Verify Supabase JWT (throws InvalidTokenError or TokenExpiredError)
  const identity: VerifiedSupabaseIdentity = await verifySupabaseAccessToken(
    token,
    supabaseUrl,
  );

  if (isRequestDatabaseLifecycleEnabled()) {
    await beginRequestDatabaseTransaction(request);
    const claims: VerifiedDatabaseClaims = {
      sub: identity.authUserId,
      role: "authenticated",
      email: identity.email,
    };
    await applyVerifiedDatabaseClaims(
      getDb() as Parameters<typeof applyVerifiedDatabaseClaims>[0],
      claims,
    );
    await assumeRestrictedDatabaseRole(
      getDb() as Parameters<typeof assumeRestrictedDatabaseRole>[0],
    );
  }

  // 3. Attach narrow identity context
  request.supabaseIdentity = {
    authUserId: identity.authUserId,
    email: identity.email,
  };
}
