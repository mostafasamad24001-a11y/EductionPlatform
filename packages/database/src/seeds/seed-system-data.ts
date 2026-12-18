import type { PermissionKey } from "@education-template/shared";

/**
 * Role-to-permission mappings — source of truth for seed data.
 *
 * Exact counts:
 *   student: 12 permissions
 *   teacher: 19 permissions
 *   admin: 27 permissions
 *   total: 58 role_permission rows
 */
export const ROLE_PERMISSION_MAPPINGS: Record<string, readonly PermissionKey[]> = {
  student: [
    "users.read",
    "attendance.read",
    "assignments.read",
    "assignments.submit",
    "assessments.read",
    "assessments.take",
    "grades.read_own",
    "content.read",
    "timetable.read",
    "notifications.read",
    "announcements.read",
    "support.cases.create",
  ],
  teacher: [
    "users.read",
    "institutions.read",
    "memberships.read",
    "attendance.read",
    "attendance.record",
    "assignments.read",
    "assignments.manage",
    "assessments.read",
    "assessments.manage",
    "grades.read_authorized",
    "grades.manage",
    "content.read",
    "content.manage",
    "timetable.read",
    "notifications.read",
    "reports.read",
    "academics.read",
    "announcements.read",
    "support.cases.create",
  ],
  admin: [
    "users.read",
    "users.manage",
    "institutions.read",
    "institutions.manage",
    "memberships.read",
    "memberships.manage",
    "attendance.read",
    "attendance.record",
    "assignments.read",
    "assignments.manage",
    "assessments.read",
    "assessments.manage",
    "grades.read_authorized",
    "grades.manage",
    "content.read",
    "content.manage",
    "timetable.read",
    "timetable.manage",
    "notifications.read",
    "notifications.manage",
    "reports.read",
    "academics.read",
    "academics.manage",
    "announcements.read",
    "announcements.manage",
    "audit.read",
    "support.cases.manage",
  ],
} as const;
