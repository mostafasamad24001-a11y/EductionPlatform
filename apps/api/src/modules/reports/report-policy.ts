import type { PermissionKey } from "@education-template/shared";

export interface ReportAccessPolicy {
  callerMembershipId: string;
  broad: boolean;
}

export function resolveReportAccessPolicy(
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
): ReportAccessPolicy {
  return { callerMembershipId, broad: permissions.has("academics.manage") };
}
