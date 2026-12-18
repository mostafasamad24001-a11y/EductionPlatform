import { sql } from "drizzle-orm";
import { getDb } from "../lib/db/database.js";
import {
  PlatformAdminRequiredError,
  PlatformAdminRevokedError,
} from "../lib/errors/app-errors.js";

/**
 * Internal platform administrator row — minimal shape for internal lookups.
 * NOT exposed to frontend/shared contracts.
 */
interface PlatformAdministratorRow {
  readonly id: string;
  readonly userId: string;
  readonly status: "active" | "revoked";
  readonly grantedAt: Date;
}

/**
 * Typed platform administrator context — attached to request.platformAdmin
 * after requirePlatformAdmin succeeds.
 *
 * Contains only validated, active platform administrator data.
 * Structurally separate from tenant authorization (request.authorization).
 */
export interface PlatformAdministratorContext {
  readonly id: string;
  readonly userId: string;
  readonly status: "active";
  readonly grantedAt: Date;
}

/**
 * Canonical nullable platform administrator lookup.
 *
 * Performs a single Drizzle query and returns the raw row state.
 * Does NOT throw for missing or revoked rows — callers decide enforcement.
 *
 * @param applicationUserId - The validated application user ID from requireIdentity
 * @returns PlatformAdministratorRow if row exists (any status), null if missing
 * @throws actual DB error on database failure (does NOT convert to null)
 */
export async function findPlatformAdministratorByUserId(
  applicationUserId: string,
): Promise<PlatformAdministratorRow | null> {
  const db = getDb();

  const rows = await db.execute<{
    mapped_application_user_id: string;
    platform_administrator_id: string;
    status: "active" | "revoked";
    granted_at: Date;
  }>(sql`
    select
      "mapped_application_user_id",
      "platform_administrator_id",
      "status",
      "granted_at"
    from "app_security"."request_platform_admin_context"()`);

  const row = rows[0];

  if (!row || row.mapped_application_user_id !== applicationUserId) {
    return null;
  }

  return {
    id: row.platform_administrator_id,
    userId: row.mapped_application_user_id,
    status: row.status,
    grantedAt: row.granted_at,
  };
}

/**
 * Resolve platform administrator status from authenticated application user ID.
 *
 * Resolution strategy:
 * 1. Query platform_administrators by user_id via findPlatformAdministratorByUserId
 * 2. If no row → PLATFORM_ADMIN_REQUIRED
 * 3. If row exists but status !== "active" → PLATFORM_ADMIN_REVOKED
 * 4. If status is "active" → return PlatformAdministratorContext
 *
 * Security guarantees:
 * - Starts from validated application user ID (from requireIdentity)
 * - Fresh from DB on every request (no cache)
 * - No JWT claim trust
 * - No tenant context involvement
 * - No institution/membership/role queries
 *
 * @param applicationUserId - The validated application user ID from requireIdentity
 * @returns PlatformAdministratorContext with active admin data
 * @throws PlatformAdminRequiredError if no platform admin record exists
 * @throws PlatformAdminRevokedError if platform admin status is not active
 */
export async function resolvePlatformAdministrator(
  applicationUserId: string,
): Promise<PlatformAdministratorContext> {
  const row = await findPlatformAdministratorByUserId(applicationUserId);

  // No row: user is not a platform administrator
  if (!row) {
    throw new PlatformAdminRequiredError();
  }

  // Status check: only "active" permits platform admin access
  if (row.status !== "active") {
    throw new PlatformAdminRevokedError();
  }

  return {
    id: row.id,
    userId: row.userId,
    status: "active",
    grantedAt: row.grantedAt,
  };
}
