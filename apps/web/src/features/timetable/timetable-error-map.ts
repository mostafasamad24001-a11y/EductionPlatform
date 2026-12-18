import { ApiClientError } from "@/lib/api-client";
import i18n from "@/features/localization/i18n";

/**
 * Map any error from a timetable query to a safe user-facing message.
 * Never exposes SQL, constraint names, raw API bodies, stack traces, or
 * internal codes.
 */
export function mapTimetableError(error: unknown): string {
  if (error instanceof ApiClientError) {
    // 401/403 handled globally (AuthGuard/AccessDenied), but keep safe copy.
    switch (error.status) {
      case 400:
        return i18n.t("errors.loadGeneric", { ns: "timetable" });
      case 403:
        return i18n.t("errors.loadForbidden", { ns: "timetable" });
      case 404:
        return i18n.t("errors.loadGeneric", { ns: "timetable" });
      case 500:
        return i18n.t("errors.loadGeneric", { ns: "timetable" });
      default:
        return i18n.t("errors.unexpected", { ns: "timetable" });
    }
  }

  if (error instanceof Error && error.message.includes("Failed to fetch")) {
    return i18n.t("errors.loadGeneric", { ns: "timetable" });
  }

  return i18n.t("errors.unexpected", { ns: "timetable" });
}

/** Detail-specific safe message for a 404 (anti-enumeration). */
export function timetableDetailNotFound(): string {
  return i18n.t("session.notFound", { ns: "timetable" });
}
