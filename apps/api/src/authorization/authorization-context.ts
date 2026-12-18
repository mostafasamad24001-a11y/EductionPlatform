import { sql } from "drizzle-orm";
import type { PermissionKey } from "@education-template/shared";
import { parsePermissionKey } from "@education-template/shared";
import { getDb } from "../lib/db/database.js";

/**
 * Typed RBAC authorization context — attached to request.authorization
 * after requireAuthorization succeeds.
 *
 * Contains only roles and permissions resolved from the validated
 * membership (request.tenant.membership.id). No platform admin state.
 * No cross-tenant union.
 */
export interface AuthorizationContext {
  readonly roles: readonly string[];
  readonly permissions: ReadonlySet<PermissionKey>;
}

/**
 * Resolve membership authorization from the validated membership ID.
 *
 * Resolution strategy:
 * 1. Single JOIN query: membership_roles → roles → role_permissions → permissions
 * 2. Scoped to one membership_id (from validated TenantContext)
 * 3. Deduplicate roles and permissions in-memory using Sets
 * 4. Validate every DB permission key against the canonical closed catalog
 *
 * Security guarantees:
 * - Starts from validated membership ID (never user_id alone)
 * - No cross-tenant union (membership_id is tenant-scoped)
 * - No JWT claim trust
 * - No permission cache
 * - Fresh from DB on every request
 * - Unknown permission keys fail closed (throw, never grant)
 *
 * @param membershipId - The validated membership ID from TenantContext
 * @returns AuthorizationContext with unique roles and permissions
 * @throws If DB returns a permission key not in the canonical catalog
 */
export async function resolveMembershipAuthorization(
  membershipId: string,
): Promise<AuthorizationContext> {
  const db = getDb();

  // Single joined query: membership_roles → roles → role_permissions → permissions
  const rows = await db.execute<{
    role_key: string;
    permission_key: string;
  }>(sql`
    select "role_key", "permission_key"
      from "app_security"."request_membership_authorization"(
        ${membershipId}::uuid
      )`);

  // Deduplicate roles and permissions using Sets
  const roleSet = new Set<string>();
  const permissionSet = new Set<PermissionKey>();

  for (const row of rows) {
    roleSet.add(row.role_key);
    // parsePermissionKey validates against the closed catalog.
    // Throws ZodError if DB contains an unknown permission — fail closed.
    permissionSet.add(parsePermissionKey(row.permission_key));
  }

  return {
    roles: Object.freeze(Array.from(roleSet)),
    permissions: Object.freeze(permissionSet),
  };
}
