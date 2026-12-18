import { ApiClientError } from "@/lib/api-client";
import i18n from "@/features/localization/i18n";
import { TimetableWriteUnavailableError } from "./use-scheduled-session-mutations";

/**
 * Map any scheduled-session write error to a safe, user-facing message.
 * Never leaks SQL, constraint names, raw API bodies, stack traces, or
 * internal codes.
 *
 * `SCHEDULED_SESSION_DUPLICATE` (409) is surfaced specifically because the
 * reason — an identical scheduled session already exists — is the one
 * actionable, non-confidential detail the user needs to correct their input.
 */
export function mapTimetableMutationError(
  error: unknown,
  action: "create" | "update" | "cancel" | "reactivate" | "delete",
): string {
  if (error instanceof TimetableWriteUnavailableError) {
    return i18n.t("errors.writeUnavailable", { ns: "timetable" });
  }

  if (error instanceof ApiClientError) {
    if (error.code === "SCHEDULED_SESSION_DUPLICATE") {
      return i18n.t("errors.duplicate", { ns: "timetable" });
    }
    if (error.code === "SCHEDULED_SESSION_ROOM_CONFLICT") return i18n.t("errors.roomConflict", { ns: "timetable" });
    if (error.code === "ROOM_ARCHIVED") return i18n.t("errors.roomArchived", { ns: "timetable" });

    switch (error.status) {
      case 400:
        return i18n.t("errors.invalidForm", { ns: "timetable" });
      case 403:
        return i18n.t("errors.changeForbidden", { ns: "timetable" });
      case 404:
        return i18n.t("errors.sessionUnavailable", { ns: "timetable" });
      case 409:
        return i18n.t("errors.conflicting", { ns: "timetable" });
      case 422:
        return i18n.t("errors.duplicateTime", { ns: "timetable" });
      case 500:
        return i18n.t("errors.saveFailed", { ns: "timetable" });
      default:
        return i18n.t("errors.unexpected", { ns: "timetable" });
    }
  }

  if (error instanceof Error && error.message.includes("Failed to fetch")) {
    return i18n.t("errors.connection", { ns: "timetable" });
  }

  return action === "delete"
    ? i18n.t("errors.deleteFailed", { ns: "timetable" })
    : i18n.t("errors.saveFailed", { ns: "timetable" });
}
