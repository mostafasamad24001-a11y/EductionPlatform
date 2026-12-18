import type { PermissionKey } from "@education-template/shared";

export interface ContentAccessPolicy {
  callerMembershipId: string;
  broad: boolean;
}

export function resolveContentAccessPolicy(
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
): ContentAccessPolicy {
  return {
    callerMembershipId,
    broad: permissions.has("academics.manage"),
  };
}
