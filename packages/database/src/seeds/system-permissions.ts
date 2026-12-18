import { PERMISSION_KEYS } from "@education-template/shared";

/**
 * System permission definitions — source of truth for permission seeds.
 *
 * Keys are derived from the canonical PERMISSION_KEYS catalog in
 * @education-template/shared. Descriptions are seed-specific metadata
 * that live here (server-side only).
 *
 * Exact count: 31
 */
export const SYSTEM_PERMISSIONS = [
  { key: PERMISSION_KEYS[0], resource: "users", action: "read", description: "Read user profiles" },
  { key: PERMISSION_KEYS[1], resource: "users", action: "manage", description: "Manage user profiles" },
  { key: PERMISSION_KEYS[2], resource: "institutions", action: "read", description: "Read institution details" },
  { key: PERMISSION_KEYS[3], resource: "institutions", action: "manage", description: "Manage institution settings" },
  { key: PERMISSION_KEYS[4], resource: "memberships", action: "read", description: "Read membership details" },
  { key: PERMISSION_KEYS[5], resource: "memberships", action: "manage", description: "Manage memberships" },
  { key: PERMISSION_KEYS[6], resource: "attendance", action: "read", description: "Read attendance records" },
  { key: PERMISSION_KEYS[7], resource: "attendance", action: "record", description: "Record attendance" },
  { key: PERMISSION_KEYS[8], resource: "assignments", action: "read", description: "Read assignments" },
  { key: PERMISSION_KEYS[9], resource: "assignments", action: "manage", description: "Manage assignments" },
  { key: PERMISSION_KEYS[10], resource: "assignments", action: "submit", description: "Submit assignments" },
  { key: PERMISSION_KEYS[11], resource: "assessments", action: "read", description: "Read assessments" },
  { key: PERMISSION_KEYS[12], resource: "assessments", action: "manage", description: "Manage assessments" },
  { key: PERMISSION_KEYS[13], resource: "assessments", action: "take", description: "Take assessments" },
  { key: PERMISSION_KEYS[14], resource: "grades", action: "read_own", description: "Read own grades" },
  { key: PERMISSION_KEYS[15], resource: "grades", action: "read_authorized", description: "Read authorized grades" },
  { key: PERMISSION_KEYS[16], resource: "grades", action: "manage", description: "Manage grades" },
  { key: PERMISSION_KEYS[17], resource: "content", action: "read", description: "Read course content" },
  { key: PERMISSION_KEYS[18], resource: "content", action: "manage", description: "Manage course content" },
  { key: PERMISSION_KEYS[19], resource: "timetable", action: "read", description: "Read timetable" },
  { key: PERMISSION_KEYS[20], resource: "timetable", action: "manage", description: "Manage timetable" },
  { key: PERMISSION_KEYS[21], resource: "notifications", action: "read", description: "Read notifications" },
  { key: PERMISSION_KEYS[22], resource: "notifications", action: "manage", description: "Manage notifications" },
  { key: PERMISSION_KEYS[23], resource: "reports", action: "read", description: "Read reports" },
  { key: PERMISSION_KEYS[24], resource: "academics", action: "read", description: "Read academic structure" },
  { key: PERMISSION_KEYS[25], resource: "academics", action: "manage", description: "Manage academic structure" },
  { key: PERMISSION_KEYS[26], resource: "announcements", action: "read", description: "Read announcements" },
  { key: PERMISSION_KEYS[27], resource: "announcements", action: "manage", description: "Manage announcements" },
  { key: PERMISSION_KEYS[28], resource: "audit", action: "read", description: "Read audit log entries" },
  { key: PERMISSION_KEYS[29], resource: "support", action: "cases.create", description: "Create own support cases" },
  { key: PERMISSION_KEYS[30], resource: "support", action: "cases.manage", description: "Manage institutional support cases" },
] as const;

export type SystemPermissionKey = (typeof SYSTEM_PERMISSIONS)[number]["key"];
