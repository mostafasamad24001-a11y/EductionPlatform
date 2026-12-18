import { sql } from "drizzle-orm";
import {
  applyValidatedTenantContext,
  ClaimBridgeError,
  validateTenantContext,
} from "@education-template/database";
import { getDb } from "../lib/db/database.js";
import {
  InstitutionContextRequiredError,
  InvalidInstitutionContextError,
  InstitutionAccessDeniedError,
  InstitutionSuspendedError,
  InstitutionArchivedError,
  MembershipInvitedError,
  MembershipSuspendedError,
  MembershipArchivedError,
} from "../lib/errors/app-errors.js";

/**
 * Valid institution statuses that permit tenant access.
 */
type InstitutionStatus = "active" | "suspended" | "archived";

/**
 * Valid membership statuses.
 */
type MembershipStatus = "invited" | "active" | "suspended" | "archived";

/**
 * Typed tenant context — attached to request.tenant after requireTenant succeeds.
 *
 * Contains only validated, active institution and membership data.
 * Downstream code may rely on:
 * - institution is active
 * - membership is active
 *
 * No roles, permissions, or platform admin data (Build 1.3C/1.3D).
 */
export interface TenantContext {
  institution: {
    id: string;
    name: string;
    slug: string;
    enabledFeatures: string[];
  };
  membership: {
    id: string;
    status: "active";
  };
}

/**
 * UUID regex for validating X-Institution-Id header value.
 */
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Parse and validate the X-Institution-Id header value.
 *
 * Returns a normalized UUID string if valid.
 * Throws specific errors for missing or malformed values.
 *
 * HTTP semantics:
 * - 400 INSTITUTION_CONTEXT_REQUIRED: header is missing or empty
 * - 400 INVALID_INSTITUTION_CONTEXT: header is not a valid UUID
 */
export function parseInstitutionId(
  value: string | undefined,
): string {
  if (value === undefined || value.trim() === "") {
    throw new InstitutionContextRequiredError();
  }

  const trimmed = value.trim();

  if (!UUID_REGEX.test(trimmed)) {
    throw new InvalidInstitutionContextError();
  }

  // Normalize to lowercase
  return trimmed.toLowerCase();
}

/**
 * Resolve tenant context from authenticated user + requested institution.
 *
 * Resolution strategy (information-leak safe):
 * 1. Query membership JOIN institution by (user_id, institution_id)
 * 2. If no row → INSTITUTION_ACCESS_DENIED (same error for nonexistent institution or no membership)
 * 3. If row exists → check institution status, then membership status
 *
 * This prevents tenant enumeration:
 * - Nonexistent institution UUID → no joined row → INSTITUTION_ACCESS_DENIED
 * - Existing institution but no membership → no joined row → INSTITUTION_ACCESS_DENIED
 *
 * @param applicationUserId - The authenticated user's application_users.id
 * @param institutionId - The requested institution UUID (already validated as UUID format)
 * @returns TenantContext with validated active institution + membership
 */
export async function resolveTenantContext(
  applicationUserId: string,
  institutionId: string,
): Promise<TenantContext> {
  const db = getDb();

  const rows = await db.execute<{
    institution_id: string;
    institution_name: string;
    institution_slug: string;
    institution_status: InstitutionStatus;
    membership_id: string;
    membership_status: MembershipStatus;
    enabled_features: string[] | null;
  }>(sql`
    select
      "tenant"."institution_id"::text as "institution_id",
      "tenant"."institution_name",
      "tenant"."institution_slug",
      "tenant"."institution_status",
      "tenant"."membership_id"::text as "membership_id",
      "tenant"."membership_status",
      "tenant"."enabled_features"
    from "app_security"."request_tenant_context"(
      ${institutionId}::uuid,
      null::uuid
    ) as "tenant"
    limit 1`);
  const row = rows[0];

  // No row: either institution doesn't exist or user has no membership
  // Same external error prevents tenant enumeration
  if (!row) {
    throw new InstitutionAccessDeniedError();
  }
  const mappedUserRows = await db.execute<{ application_user_id: string | null }>(
    sql`select "app_security"."application_user_id"()::text as "application_user_id"`,
  );
  if (mappedUserRows[0]?.application_user_id !== applicationUserId) {
    throw new InstitutionAccessDeniedError();
  }

  // Institution status check (only after membership is confirmed)
  const instStatus = row.institution_status;
  if (instStatus === "suspended") {
    throw new InstitutionSuspendedError();
  }
  if (instStatus === "archived") {
    throw new InstitutionArchivedError();
  }

  // Membership status check
  const memStatus = row.membership_status;
  if (memStatus === "invited") {
    throw new MembershipInvitedError();
  }
  if (memStatus === "suspended") {
    throw new MembershipSuspendedError();
  }
  if (memStatus === "archived") {
    throw new MembershipArchivedError();
  }

  try {
    const validated = await validateTenantContext(
      db as Parameters<typeof validateTenantContext>[0],
      { institutionId, membershipId: row.membership_id },
    );
    // The bridge deliberately revalidates before installing tenant context.
    // A revoked membership or missing role at either validation fails closed.
    await applyValidatedTenantContext(
      db as Parameters<typeof applyValidatedTenantContext>[0],
      validated,
    );
  } catch (error) {
    if (error instanceof ClaimBridgeError) {
      throw new InstitutionAccessDeniedError();
    }
    throw error;
  }

  return {
    institution: {
      id: row.institution_id,
      name: row.institution_name,
      slug: row.institution_slug,
      enabledFeatures: row.enabled_features ?? [
        "announcements",
        "reports",
        "content",
      ],
    },
    membership: {
      id: row.membership_id,
      status: "active",
    },
  };
}
