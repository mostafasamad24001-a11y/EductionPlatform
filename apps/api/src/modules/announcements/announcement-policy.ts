import type { PermissionKey } from "@education-template/shared";

export interface AnnouncementAccessPolicy {
  callerMembershipId: string;
  isManager: boolean;
}

export function resolveAnnouncementAccessPolicy(
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
): AnnouncementAccessPolicy {
  return {
    callerMembershipId,
    isManager: permissions.has("announcements.manage"),
  };
}
