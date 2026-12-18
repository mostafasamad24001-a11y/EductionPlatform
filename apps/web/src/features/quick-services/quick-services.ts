import type { InstitutionFeatureFlag, PermissionKey } from "@education-template/shared";

export type QuickServiceLabelKey =
  | "quickLinks.timetable"
  | "quickLinks.attendance"
  | "quickLinks.attendanceReport"
  | "quickLinks.assignments"
  | "quickLinks.manageAssignments"
  | "quickLinks.assessments"
  | "quickLinks.manageAssessments"
  | "quickLinks.grades"
  | "quickLinks.manageGrades"
  | "quickLinks.content"
  | "quickLinks.reports"
  | "quickLinks.notifications"
  | "quickLinks.users"
  | "quickLinks.academic"
  | "quickLinks.announcements"
  | "quickLinks.support";

export type QuickServiceIcon =
  | "calendar"
  | "attendance"
  | "assignment"
  | "assessment"
  | "grades"
  | "content"
  | "reports"
  | "notifications"
  | "users"
  | "academic"
  | "announcements"
  | "support";

export interface QuickService {
  id: string;
  labelKey: QuickServiceLabelKey;
  to: string;
  icon: QuickServiceIcon;
}

export interface QuickServiceContext {
  can: (permission: PermissionKey) => boolean;
  roles: readonly string[];
  capabilities: Readonly<
    Pick<Record<InstitutionFeatureFlag, boolean>, "announcements" | "content" | "reports">
  >;
}

/**
 * Resolve shortcuts only to existing destinations the current member can use.
 * This registry is shared by the dashboard's quick links and the full launcher.
 */
export function resolveQuickServices(context: QuickServiceContext): QuickService[] {
  const { can, roles, capabilities } = context;
  const services: QuickService[] = [];
  const add = (id: string, labelKey: QuickServiceLabelKey, to: string, icon: QuickServiceIcon) => {
    services.push({ id, labelKey, to, icon });
  };

  if (can("timetable.read")) add("timetable", "quickLinks.timetable", "/timetable", "calendar");
  if (can("attendance.read")) add("attendance", "quickLinks.attendance", "/attendance", "attendance");
  if (roles.includes("student") && can("attendance.read") && capabilities.reports) {
    add("attendance-report", "quickLinks.attendanceReport", "/attendance/report", "reports");
  }
  if (can("assignments.submit") && can("assignments.read")) {
    add("assignments", "quickLinks.assignments", "/assignments", "assignment");
  }
  if (can("assignments.manage")) {
    add("manage-assignments", "quickLinks.manageAssignments", "/assignments/manage", "assignment");
  }
  if (can("assessments.take") && can("assessments.read")) {
    add("assessments", "quickLinks.assessments", "/assessments", "assessment");
  }
  if (can("assessments.manage")) {
    add("manage-assessments", "quickLinks.manageAssessments", "/assessments/manage", "assessment");
  }
  if (can("grades.read_own")) add("grades", "quickLinks.grades", "/grades", "grades");
  if (can("grades.read_authorized")) {
    add("manage-grades", "quickLinks.manageGrades", "/grades/manage", "grades");
  }
  if (capabilities.content && can("content.read")) {
    add(
      "content",
      "quickLinks.content",
      can("content.manage") ? "/content/manage" : "/content",
      "content",
    );
  }
  if (capabilities.reports && can("reports.read")) {
    add("reports", "quickLinks.reports", "/reports", "reports");
  }
  if (can("notifications.read")) {
    add("notifications", "quickLinks.notifications", "/notifications", "notifications");
  }
  if (capabilities.announcements && can("announcements.manage")) {
    add(
      "announcements",
      "quickLinks.announcements",
      "/academic/announcements/manage",
      "announcements",
    );
  } else if (capabilities.announcements && can("announcements.read")) {
    add(
      "announcements",
      "quickLinks.announcements",
      "/academic/announcements",
      "announcements",
    );
  }
  if (can("users.manage")) add("users", "quickLinks.users", "/admin/users", "users");
  if (can("academics.read")) add("academic", "quickLinks.academic", "/academic", "academic");
  if (can("support.cases.create")) {
    add("support", "quickLinks.support", "/support", "support");
  }

  return services;
}
