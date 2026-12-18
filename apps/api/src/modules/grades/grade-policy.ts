import type { PermissionKey } from "@education-template/shared";

export interface GradeAccessPolicy {
  callerMembershipId: string;
  broad: boolean;
}

/**
 * Manager read (grades.read_authorized) availability:
 * - broad ← academics.manage resolves instantly.
 * - otherwise the caller must hold a CURRENT teaching assignment on the
 *   offering (resolved per-request with a FOR UPDATE lock on writes).
 *
 * Mutations add `grades.manage` independently at the route layer and re-check
 * the same resource policy inside their transaction.
 */
export function resolveGradeAccessPolicy(
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
): GradeAccessPolicy {
  return { callerMembershipId, broad: permissions.has("academics.manage") };
}