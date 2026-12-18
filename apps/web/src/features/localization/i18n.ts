import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import {
  DEFAULT_INSTITUTION_LOCALE,
  institutionLocaleSchema,
} from "@education-template/shared";
import { resolveSupportedLocale } from "./locale-domain";

import commonEn from "./resources/en/common.json";
import navigationEn from "./resources/en/navigation.json";
import authEn from "./resources/en/auth.json";
import dashboardEn from "./resources/en/dashboard.json";
import announcementsEn from "./resources/en/announcements.json";
import auditLogEn from "./resources/en/audit-log.json";
import platformAdminEn from "./resources/en/platform-admin.json";
import settingsEn from "./resources/en/settings.json";
import featureUnavailableEn from "./resources/en/feature-unavailable.json";
import supportEn from "./resources/en/support.json";
import reportsEn from "./resources/en/reports.json";
import attendanceEn from "./resources/en/attendance.json";
import academicsEn from "./resources/en/academics.json";
import timetableEn from "./resources/en/timetable.json";
import assessmentsEn from "./resources/en/assessments.json";
import contentEn from "./resources/en/content.json";
import gradesEn from "./resources/en/grades.json";
import participationEn from "./resources/en/participation.json";
import assignmentsEn from "./resources/en/assignments.json";
import notificationsEn from "./resources/en/notifications.json";
import institutionsEn from "./resources/en/institutions.json";

import commonAr from "./resources/ar/common.json";
import navigationAr from "./resources/ar/navigation.json";
import authAr from "./resources/ar/auth.json";
import dashboardAr from "./resources/ar/dashboard.json";
import announcementsAr from "./resources/ar/announcements.json";
import auditLogAr from "./resources/ar/audit-log.json";
import platformAdminAr from "./resources/ar/platform-admin.json";
import settingsAr from "./resources/ar/settings.json";
import featureUnavailableAr from "./resources/ar/feature-unavailable.json";
import supportAr from "./resources/ar/support.json";
import reportsAr from "./resources/ar/reports.json";
import attendanceAr from "./resources/ar/attendance.json";
import academicsAr from "./resources/ar/academics.json";
import timetableAr from "./resources/ar/timetable.json";
import assessmentsAr from "./resources/ar/assessments.json";
import contentAr from "./resources/ar/content.json";
import gradesAr from "./resources/ar/grades.json";
import participationAr from "./resources/ar/participation.json";
import assignmentsAr from "./resources/ar/assignments.json";
import notificationsAr from "./resources/ar/notifications.json";
import institutionsAr from "./resources/ar/institutions.json";

const STORAGE_KEY = "education-template:locale";
const reportMissingTranslations =
  import.meta.env.DEV || import.meta.env.MODE === "test";
const reportedMissingKeys = new Set<string>();

function getInitialLanguage(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return resolveSupportedLocale(stored);
  } catch {
    // localStorage unavailable (incognito, SSR)
  }
  return DEFAULT_INSTITUTION_LOCALE;
}

i18n.use(initReactI18next).init({
  resources: {
    en: {
      common: commonEn,
      navigation: navigationEn,
      auth: authEn,
      dashboard: dashboardEn,
      announcements: announcementsEn,
      "audit-log": auditLogEn,
      "platform-admin": platformAdminEn,
      settings: settingsEn,
      "feature-unavailable": featureUnavailableEn,
      support: supportEn,
      reports: reportsEn,
      attendance: attendanceEn,
      academics: academicsEn,
      timetable: timetableEn,
      assessments: assessmentsEn,
      content: contentEn,
      grades: gradesEn,
      participation: participationEn,
      assignments: assignmentsEn,
      notifications: notificationsEn,
      institutions: institutionsEn,
    },
    ar: {
      common: commonAr,
      navigation: navigationAr,
      auth: authAr,
      dashboard: dashboardAr,
      announcements: announcementsAr,
      "audit-log": auditLogAr,
      "platform-admin": platformAdminAr,
      settings: settingsAr,
      "feature-unavailable": featureUnavailableAr,
      support: supportAr,
      reports: reportsAr,
      attendance: attendanceAr,
      academics: academicsAr,
      timetable: timetableAr,
      assessments: assessmentsAr,
      content: contentAr,
      grades: gradesAr,
      participation: participationAr,
      assignments: assignmentsAr,
      notifications: notificationsAr,
      institutions: institutionsAr,
    },
  },
  lng: getInitialLanguage(),
  supportedLngs: [...institutionLocaleSchema.options],
  load: "currentOnly",
  fallbackLng: DEFAULT_INSTITUTION_LOCALE,
  ns: [
    "common",
    "navigation",
    "auth",
    "dashboard",
    "announcements",
    "audit-log",
    "platform-admin",
    "settings",
    "feature-unavailable",
    "support",
    "reports",
    "attendance",
    "academics",
    "timetable",
    "assessments",
    "content",
    "grades",
    "participation",
    "assignments",
    "notifications",
    "institutions",
  ],
  defaultNS: "common",
  fallbackNS: "common",
  saveMissing: reportMissingTranslations,
  missingKeyHandler: reportMissingTranslations
    ? (languages, namespace, key) => {
        const warningKey = `${namespace}:${key}`;
        if (reportedMissingKeys.has(warningKey)) return;
        reportedMissingKeys.add(warningKey);
        console.warn(
          `[i18n] Missing translation "${key}" in namespace "${namespace}" (${languages.join(", ")}).`,
        );
      }
    : undefined,
  interpolation: {
    escapeValue: false,
  },
  react: {
    useSuspense: false,
  },
});

export default i18n;
