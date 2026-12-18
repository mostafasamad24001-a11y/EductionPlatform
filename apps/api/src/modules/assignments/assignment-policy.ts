import type { PermissionKey } from "@education-template/shared";

export interface AssignmentAccessPolicy { callerMembershipId: string; broad: boolean }
export function resolveAssignmentAccessPolicy(callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>): AssignmentAccessPolicy {
  return { callerMembershipId, broad: permissions.has("academics.manage") };
}
