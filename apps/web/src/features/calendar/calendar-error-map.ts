import { ApiClientError } from "@/lib/api-client";
import i18n from "@/features/localization/i18n";
import { userFacingErrorMessage } from "@/lib/user-facing-error";

const calendarErrorKeys = {
  CALENDAR_EVENT_TEMPORAL_INVALID: "common:calendarErrors.temporalInvalid",
  CALENDAR_EVENT_LOCAL_TIME_INVALID: "common:calendarErrors.localTimeInvalid",
  CALENDAR_EVENT_LOCAL_TIME_AMBIGUOUS: "common:calendarErrors.localTimeAmbiguous",
  CALENDAR_EVENT_RANGE_EXCEEDED: "common:calendarErrors.rangeExceeded",
  CALENDAR_EVENT_YEAR_TERM_MISMATCH: "common:calendarErrors.yearTermMismatch",
  CALENDAR_EVENT_YEAR_CLOSED: "common:calendarErrors.yearClosed",
  CALENDAR_EVENT_TERM_CLOSED: "common:calendarErrors.termClosed",
  CALENDAR_EVENT_YEAR_NOT_FOUND: "common:calendarErrors.yearNotFound",
  CALENDAR_EVENT_TERM_NOT_FOUND: "common:calendarErrors.termNotFound",
  CALENDAR_EVENT_NOT_FOUND: "common:calendarErrors.eventNotFound",
  CALENDAR_EVENT_CROSS_TENANT: "common:calendarErrors.crossTenantNotFound",
} as const;

/** Thrown when a calendar write is attempted without write permission. */
export class CalendarWriteUnavailableError extends Error {
  constructor() {
    super("Calendar write unavailable: missing academics.manage permission or institution selection");
    this.name = "CalendarWriteUnavailableError";
  }
}

/**
 * Map API error codes to user-facing messages for calendar operations.
 * Used by form validation and toast notifications.
 */
export function mapCalendarError(error: unknown): string {
  if (error instanceof CalendarWriteUnavailableError) {
    return i18n.t("common:calendarErrors.writeUnavailable");
  }

  if (error instanceof ApiClientError) {
    const key =
      calendarErrorKeys[error.code as keyof typeof calendarErrorKeys];
    if (key) return i18n.t(key);
  }

  return userFacingErrorMessage(error);
}