import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  calendarEventTypeSchema,
  createCalendarEventRequestSchema,
  updateCalendarEventRequestSchema,
  type CalendarEventResponse,
  type CalendarEventType,
  type CreateCalendarEventRequest,
  type UpdateCalendarEventRequest,
} from "@education-template/shared";
import { useTranslation } from "react-i18next";
import { todayCivil } from "@/features/timetable/dates";
import { mapCalendarError } from "./calendar-error-map";
import { useCalendarWriteGate } from "./calendar-gate";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

type CalendarEventFormState = {
  title: string;
  description: string;
  location: string;
  eventType: CalendarEventType;
  temporalMode: "all_day" | "timed";
  allDayStartDate: string;
  allDayEndDate: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
};

type CalendarEventFormInput =
  | CreateCalendarEventRequest
  | UpdateCalendarEventRequest;

function getLocalDateTime(value: string | null | undefined, timeZone: string) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map(({ type, value: partValue }) => [type, partValue]),
  );
  if (!parts.year || !parts.month || !parts.day || !parts.hour || !parts.minute) {
    return null;
  }

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

function addOneHour(time: string) {
  const [hourValue, minuteValue] = time.split(":").map(Number);
  const minutes = (hourValue ?? 9) * 60 + (minuteValue ?? 0) + 60;
  if (minutes >= 24 * 60) return "23:59";
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function createInitialFormState(
  initialDate: string | undefined,
  initialTime: string | undefined,
  initialEvent: CalendarEventResponse | undefined,
  timeZone: string,
): CalendarEventFormState {
  const today = todayCivil(timeZone);
  const eventStart =
    initialEvent?.temporalMode === "timed"
      ? getLocalDateTime(initialEvent.startsAt, timeZone)
      : null;
  const eventEnd =
    initialEvent?.temporalMode === "timed"
      ? getLocalDateTime(initialEvent.endsAt, timeZone)
      : null;
  const startDate = eventStart?.date ?? initialDate ?? today;
  const startTime = eventStart?.time ?? initialTime ?? "09:00";

  return {
    title: initialEvent?.title ?? "",
    description: initialEvent?.description ?? "",
    location: initialEvent?.location ?? "",
    eventType: initialEvent?.eventType ?? "general",
    temporalMode: initialEvent?.temporalMode ?? (initialTime ? "timed" : "all_day"),
    allDayStartDate: initialEvent?.allDayStartDate ?? initialDate ?? today,
    allDayEndDate: initialEvent?.allDayEndDate ?? initialDate ?? today,
    startDate,
    startTime,
    endDate: eventEnd?.date ?? startDate,
    endTime: eventEnd?.time ?? addOneHour(startTime),
  };
}

/**
 * CalendarEventFormDialog — modal for creating/editing calendar events.
 * Uses discriminated union to enforce mode exclusivity.
 * Validates date ranges, DST-aware conversion, and author RBAC.
 */
export function CalendarEventFormDialog({
  open,
  onClose,
  onSubmit,
  onDelete,
  mode,
  eventId,
  initialEvent,
  initialDate,
  initialTime,
  institutionTimezone,
  isSubmitting,
  submitError,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: CalendarEventFormInput) => Promise<void>;
  onDelete?: (eventId: string) => Promise<void>;
  mode: "create" | "edit";
  eventId?: string;
  initialEvent?: CalendarEventResponse;
  initialDate?: string;
  initialTime?: string;
  institutionTimezone: string;
  isSubmitting: boolean;
  submitError?: string;
}) {
  const { t } = useTranslation("common");
  const { canWrite } = useCalendarWriteGate();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [formState, setFormState] = useState(() =>
    createInitialFormState(initialDate, initialTime, initialEvent, institutionTimezone),
  );
  const [localError, setLocalError] = useState<string | null>(null);
  useModalFocus(dialogRef, { active: open, onEscape: onClose });

  useEffect(() => {
    if (!open) return;
    setFormState(
      createInitialFormState(initialDate, initialTime, initialEvent, institutionTimezone),
    );
    setLocalError(null);
  }, [open, mode, initialDate, initialTime, initialEvent, institutionTimezone]);

  // Submit handler
  const handleSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();

      if (!canWrite) {
        setLocalError(t("noPermission"));
        return;
      }

      try {
        setLocalError(null);
        const content = {
          title: formState.title,
          description: formState.description.trim() || null,
          location: formState.location.trim() || null,
          eventType: formState.eventType,
        };
        const temporal =
          formState.temporalMode === "all_day"
            ? {
                temporalMode: "all_day" as const,
                allDayStartDate: formState.allDayStartDate,
                allDayEndDate: formState.allDayEndDate,
              }
            : {
                temporalMode: "timed" as const,
                startDate: formState.startDate,
                startTime: formState.startTime,
                endDate: formState.endDate,
                endTime: formState.endTime,
              };
        const validated =
          mode === "create"
            ? createCalendarEventRequestSchema.parse({ ...content, ...temporal })
            : updateCalendarEventRequestSchema.parse({
                ...content,
                temporal:
                  formState.temporalMode === "all_day"
                    ? {
                        temporalMode: "all_day",
                        allDayStartDate: formState.allDayStartDate,
                        allDayEndDate: formState.allDayEndDate,
                      }
                    : {
                        temporalMode: "timed",
                        startDate: formState.startDate,
                        startTime: formState.startTime,
                        endDate: formState.endDate,
                        endTime: formState.endTime,
                      },
              });

        await onSubmit(validated);
      } catch (error) {
        setLocalError(mapCalendarError(error));
      }
    },
    [canWrite, formState, mode, onSubmit, t],
  );

  const handleDelete = useCallback(async () => {
    if (!eventId || !onDelete || !canWrite) return;
    if (!window.confirm(t("confirmDelete"))) return;
    setLocalError(null);
    try {
      await onDelete(eventId);
    } catch (error) {
      setLocalError(mapCalendarError(error));
    }
  }, [eventId, onDelete, canWrite, t]);

  const onDateChange = useCallback((date: string) => {
    setFormState((previous) => ({
      ...previous,
      allDayStartDate: date,
      allDayEndDate:
        previous.allDayEndDate < date ? date : previous.allDayEndDate,
    }));
  }, []);

  if (!open) return null;

  const errorMessage = localError ?? submitError;

  return (
    <div className="app-dialog-overlay-safe fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-60 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-event-dialog-title"
        tabIndex={-1}
        className="app-dialog-surface relative w-full max-w-6xl rounded-lg bg-white shadow-2xl"
      >
        <div className="p-6 border-b border-gray-200">
          <h2 id="calendar-event-dialog-title" className="text-xl font-bold text-gray-900">
            {mode === "create"
              ? t("newEvent") || "New Calendar Event"
              : canWrite
                ? t("editEvent") || "Edit Event"
                : t("eventDetails") || "Calendar event details"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="absolute end-4 top-2 rounded-md p-1.5 hover:bg-gray-100"
            aria-label={t("close") || "Close"}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <form
          id="calendar-event-form"
          onSubmit={handleSubmit}
          className="p-6 space-y-4"
          noValidate
        >
          <fieldset disabled={!canWrite} className="calendar-event-fields">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="calendar-event-title" className="block text-sm font-medium text-gray-700 mb-1">
                {t("title") || "Title"}
              </label>
              <input
                id="calendar-event-title"
                type="text"
                dir="auto"
                value={formState.title}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, title: e.target.value }))}
                placeholder={t("eventTitlePlaceholder") || "Enter event title"}
                required
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label htmlFor="calendar-event-type" className="block text-sm font-medium text-gray-700 mb-1">
                {t("eventType") || "Event type"}
              </label>
              <select
                id="calendar-event-type"
                value={formState.eventType}
                onChange={(e) => {
                  const eventType = calendarEventTypeSchema.safeParse(e.target.value);
                  if (eventType.success) {
                    setFormState((s) => ({ ...s, eventType: eventType.data }));
                  }
                }}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="general">{t("general") || "General"}</option>
                <option value="academic">{t("academic") || "Academic"}</option>
                <option value="exam">{t("exam") || "Exam"}</option>
                <option value="deadline">{t("deadline") || "Deadline"}</option>
                <option value="meeting">{t("meeting") || "Meeting"}</option>
                <option value="activity">{t("activity") || "Activity"}</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="calendar-event-description">
                {t("description")}
              </label>
              <textarea
                id="calendar-event-description"
                dir="auto"
                value={formState.description}
                onChange={(e) => setFormState((s) => ({ ...s, description: e.target.value }))}
                rows={3}
                maxLength={4000}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="calendar-event-location">
                {t("location")}
              </label>
              <input
                id="calendar-event-location"
                type="text"
                dir="auto"
                value={formState.location}
                onChange={(e) => setFormState((s) => ({ ...s, location: e.target.value }))}
                maxLength={255}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="calendar-temporal-mode" className="block text-sm font-medium text-gray-700 mb-1">
                {t("temporalMode") || "Temporal mode"}
              </label>
              <select
                id="calendar-temporal-mode"
                value={formState.temporalMode}
                onChange={(e) => {
                  const mode = e.target.value as "all_day" | "timed";
                  setFormState((state) => ({
                    ...state,
                    temporalMode: mode,
                    allDayStartDate: state.allDayStartDate || state.startDate,
                    allDayEndDate: state.allDayEndDate || state.endDate || state.startDate,
                    startDate: state.startDate || state.allDayStartDate,
                    endDate: state.endDate || state.allDayEndDate || state.allDayStartDate,
                    startTime: state.startTime || "09:00",
                    endTime: state.endTime || "10:00",
                  }));
                }}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="all_day">{t("allDay") || "All day"}</option>
                <option value="timed">{t("timed") || "Timed"}</option>
              </select>
            </div>

            <div
              id="allDayDateGroup"
              className={formState.temporalMode === "all_day" ? "space-y-2" : "hidden"}
            >
              <label htmlFor="calendar-all-day-start-date" className="block text-sm font-medium text-gray-700">
                {t("allDayStartDate") || "All day start date"}
              </label>
              <input
                id="calendar-all-day-start-date"
                type="date"
                value={formState.allDayStartDate}
                onChange={(e) => onDateChange(e.target.value)}
                min={todayCivil(institutionTimezone)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              {formState.temporalMode === "all_day" && (
                <>
                  <label htmlFor="calendar-all-day-end-date" className="block text-sm font-medium text-gray-700">
                    {t("allDayEndDate") || "All day end date"}
                  </label>
                  <input
                    id="calendar-all-day-end-date"
                    type="date"
                    value={formState.allDayEndDate}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, allDayEndDate: e.target.value }))}
                    min={formState.allDayStartDate}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </>
              )}
            </div>

            <div
              id="timedDateTimeGroup"
              className={formState.temporalMode === "timed" ? "space-y-2" : "hidden"}
            >
              <label htmlFor="calendar-start-date" className="block text-sm font-medium text-gray-700">
                {t("startDate") || "Start date"}
              </label>
              <input
                id="calendar-start-date"
                type="date"
                value={formState.startDate}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, startDate: e.target.value }))}
                min={todayCivil(institutionTimezone)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <label htmlFor="calendar-start-time" className="block text-sm font-medium text-gray-700">
                {t("startTime") || "Start time"}
              </label>
              <input
                id="calendar-start-time"
                type="time"
                value={formState.startTime}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, startTime: e.target.value }))}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <label htmlFor="calendar-end-date" className="block text-sm font-medium text-gray-700">
                {t("endDate") || "End date"}
              </label>
              <input
                id="calendar-end-date"
                type="date"
                value={formState.endDate}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, endDate: e.target.value }))}
                min={todayCivil(institutionTimezone)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <label htmlFor="calendar-end-time" className="block text-sm font-medium text-gray-700">
                {t("endTime") || "End time"}
              </label>
              <input
                id="calendar-end-time"
                type="time"
                value={formState.endTime}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, endTime: e.target.value }))}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>
          {errorMessage && (
            <p role="alert" className="text-sm text-red-700">
              {errorMessage}
            </p>
          )}
          </fieldset>
        </form>

        <div className="flex flex-wrap justify-between gap-3 border-t border-gray-200 p-6">
          <div>
            {canWrite && mode === "edit" && eventId && onDelete && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={!canWrite || isSubmitting}
                className="rounded-md border border-red-200 px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {t("delete")}
              </button>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
          >
            {canWrite ? t("cancel") || "Cancel" : t("close") || "Close"}
          </button>
          {canWrite && <button
            type="submit"
            form="calendar-event-form"
            disabled={isSubmitting}
            className={[
              "rounded-md px-4 py-2 text-sm font-medium",
              isSubmitting && "opacity-50 cursor-not-allowed",
              "bg-blue-600 text-white hover:bg-blue-700",
            ].join(" ")}
          >
            {isSubmitting ? t("saving") || "Saving..." : t("submit") || "Submit"}
          </button>}
          </div>
        </div>
      </div>
    </div>
  );
}
