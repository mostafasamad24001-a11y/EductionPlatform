import type { PermissionKey } from "@education-template/shared";

export interface AttendanceAccessPolicy {
  callerMembershipId: string;
  broad: boolean;
}

export function resolveAttendanceAccessPolicy(
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
): AttendanceAccessPolicy {
  return {
    callerMembershipId,
    broad: permissions.has("timetable.manage"),
  };
}
