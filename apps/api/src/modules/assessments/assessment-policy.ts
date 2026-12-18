import type { PermissionKey } from "@education-template/shared";

export interface AssessmentAccessPolicy {
  callerMembershipId: string;
  broad: boolean;
}

export function resolveAssessmentAccessPolicy(
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
): AssessmentAccessPolicy {
  return { callerMembershipId, broad: permissions.has("academics.manage") };
}
