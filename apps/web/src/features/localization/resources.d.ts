import common from "./resources/en/common.json";
import navigation from "./resources/en/navigation.json";
import auth from "./resources/en/auth.json";
import dashboard from "./resources/en/dashboard.json";
import announcements from "./resources/en/announcements.json";
import auditLog from "./resources/en/audit-log.json";
import platformAdmin from "./resources/en/platform-admin.json";
import settings from "./resources/en/settings.json";
import featureUnavailable from "./resources/en/feature-unavailable.json";
import support from "./resources/en/support.json";
import reports from "./resources/en/reports.json";
import attendance from "./resources/en/attendance.json";
import academics from "./resources/en/academics.json";
import timetable from "./resources/en/timetable.json";
import assessments from "./resources/en/assessments.json";
import content from "./resources/en/content.json";
import grades from "./resources/en/grades.json";
import participation from "./resources/en/participation.json";
import assignments from "./resources/en/assignments.json";
import notifications from "./resources/en/notifications.json";
import institutions from "./resources/en/institutions.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof common;
      navigation: typeof navigation;
      auth: typeof auth;
      dashboard: typeof dashboard;
      announcements: typeof announcements;
      "audit-log": typeof auditLog;
      "platform-admin": typeof platformAdmin;
      settings: typeof settings;
      "feature-unavailable": typeof featureUnavailable;
      support: typeof support;
      reports: typeof reports;
      attendance: typeof attendance;
      academics: typeof academics;
      timetable: typeof timetable;
      assessments: typeof assessments;
      content: typeof content;
      grades: typeof grades;
      participation: typeof participation;
      assignments: typeof assignments;
      notifications: typeof notifications;
      institutions: typeof institutions;
    };
  }
}
