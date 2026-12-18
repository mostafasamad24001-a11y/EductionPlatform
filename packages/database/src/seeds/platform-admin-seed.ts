/**
 * Platform Administrator bootstrap seed — reusable library (no import side effects).
 *
 * Frozen by PLATFORM-ADMIN-PLAN.md §6 / §17.4. This is the ONLY supported way
 * to establish the first Platform Administrator: operator-controlled seed/CLI.
 * There is deliberately no HTTP bootstrap route.
 *
 * Contract:
 *   - input: PLATFORM_ADMIN_APPLICATION_USER_ID (existing application_users UUID)
 *   - target must exist AND have status = 'active'
 *   - never creates an application user, tenant membership, role, or permission
 *   - never writes to audit_logs
 *
 * Idempotency (three outcomes):
 *   absent row            -> INSERT active
 *   active row            -> no-op success
 *   revoked row           -> conditional UPDATE of the SAME row -> active
 */

import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../schema/index.js";
import { application_users } from "../schema/application-users.js";
import { platform_administrators } from "../schema/platform-administrators.js";

/**
 * Environment variable consumed by the seed CLI.
 * Belongs to the seed command execution path only — the API server never reads it.
 */
export const PLATFORM_ADMIN_APPLICATION_USER_ID_ENV =
  "PLATFORM_ADMIN_APPLICATION_USER_ID";

/**
 * Frozen format check (§6). Local regex on purpose: `packages/database`
 * declares no zod dependency and must not gain one (§31).
 */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PlatformAdminSeedErrorCode =
  | "PLATFORM_ADMIN_SEED_ENV_MISSING"
  | "PLATFORM_ADMIN_SEED_INVALID_USER_ID"
  | "PLATFORM_ADMIN_SEED_TARGET_MISSING"
  | "PLATFORM_ADMIN_SEED_TARGET_INACTIVE";

/**
 * Plain Error subclass carrying a stable operator-facing `code` (§6).
 */
export class PlatformAdminSeedError extends Error {
  readonly code: PlatformAdminSeedErrorCode;

  constructor(code: PlatformAdminSeedErrorCode, message: string) {
    super(message);
    this.name = "PlatformAdminSeedError";
    this.code = code;
  }
}

export type PlatformAdminSeedOutcome = "created" | "already-active" | "reactivated";

export interface PlatformAdminSeedResult {
  outcome: PlatformAdminSeedOutcome;
  administratorId: string;
}

export type PlatformAdminSeedDb = PostgresJsDatabase<typeof schema>;

/**
 * Read and validate the operator-supplied target user id.
 * Fail-closed: missing, blank, or malformed input throws before any DB call.
 */
export function readPlatformAdminApplicationUserId(
  env: Record<string, string | undefined>,
): string {
  const raw = env[PLATFORM_ADMIN_APPLICATION_USER_ID_ENV];
  if (raw === undefined || raw === null || raw.trim() === "") {
    throw new PlatformAdminSeedError(
      "PLATFORM_ADMIN_SEED_ENV_MISSING",
      `${PLATFORM_ADMIN_APPLICATION_USER_ID_ENV} environment variable is required.`,
    );
  }

  const value = raw.trim();
  if (!UUID_PATTERN.test(value)) {
    throw new PlatformAdminSeedError(
      "PLATFORM_ADMIN_SEED_INVALID_USER_ID",
      `${PLATFORM_ADMIN_APPLICATION_USER_ID_ENV} must be a valid UUID.`,
    );
  }

  return value;
}

/**
 * Bootstrap / recover a Platform Administrator for `applicationUserId`.
 *
 * Runs as a single transaction: the target user is read with `FOR SHARE` so the
 * "target must be active" rule cannot be invalidated by a concurrent status
 * change, then the existing row (if any) is read and either left untouched,
 * reactivated in place, or inserted.
 *
 * Concurrency: the unique index `platform_administrators_user_id_active_idx`
 * on `user_id` is authoritative — a duplicate insert cannot be committed.
 */
export async function runPlatformAdminSeed(
  db: PlatformAdminSeedDb,
  applicationUserId: string,
): Promise<PlatformAdminSeedResult> {
  if (!UUID_PATTERN.test(applicationUserId)) {
    throw new PlatformAdminSeedError(
      "PLATFORM_ADMIN_SEED_INVALID_USER_ID",
      `${PLATFORM_ADMIN_APPLICATION_USER_ID_ENV} must be a valid UUID.`,
    );
  }

  return db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(application_users)
      .where(eq(application_users.id, applicationUserId))
      .for("share");

    if (!target) {
      throw new PlatformAdminSeedError(
        "PLATFORM_ADMIN_SEED_TARGET_MISSING",
        "Target application user not found.",
      );
    }

    if (target.status !== "active") {
      throw new PlatformAdminSeedError(
        "PLATFORM_ADMIN_SEED_TARGET_INACTIVE",
        "Target application user is not active.",
      );
    }

    const [existing] = await tx
      .select()
      .from(platform_administrators)
      .where(eq(platform_administrators.user_id, applicationUserId));

    if (existing) {
      if (existing.status === "active") {
        return { outcome: "already-active", administratorId: existing.id };
      }

      const reactivated = requireSingleRow(
        await tx
          .update(platform_administrators)
          .set({
            status: "active",
            granted_at: new Date(),
            revoked_at: null,
            updated_at: new Date(),
          })
          .where(eq(platform_administrators.id, existing.id))
          .returning(),
        "platform administrator reactivation affected no rows",
      );

      return { outcome: "reactivated", administratorId: reactivated.id };
    }

    const created = requireSingleRow(
      await tx
        .insert(platform_administrators)
        .values({
          user_id: applicationUserId,
          status: "active",
          revoked_at: null,
        })
        .returning(),
      "platform administrator insert returned no rows",
    );

    return { outcome: "created", administratorId: created.id };
  });
}

type PlatformAdministratorRow = typeof platform_administrators.$inferSelect;

function requireSingleRow(rows: PlatformAdministratorRow[], message: string): PlatformAdministratorRow {
  const row = rows[0];
  if (!row) {
    throw new Error(message);
  }
  return row;
}

