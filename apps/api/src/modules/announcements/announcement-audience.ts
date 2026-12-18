export type AnnouncementAudience = "all" | "students" | "teachers" | "parents";

const ROLE_AUDIENCE: Readonly<Record<string, Exclude<AnnouncementAudience, "all">>> = {
  student: "students",
  teacher: "teachers",
  parent: "parents",
};

const ALL_AUDIENCES: readonly AnnouncementAudience[] = [
  "all",
  "students",
  "teachers",
  "parents",
];

/**
 * Audience access is derived only from the server authorization context.
 * Unknown/custom roles fail closed to announcements addressed to everyone.
 */
export function visibleAnnouncementAudiences(
  roles: readonly string[],
  canManageAnnouncements: boolean,
): AnnouncementAudience[] {
  if (canManageAnnouncements) return [...ALL_AUDIENCES];
  const audiences = new Set<AnnouncementAudience>(["all"]);
  for (const role of roles) {
    const audience = ROLE_AUDIENCE[role];
    if (audience) audiences.add(audience);
  }
  return [...audiences];
}
