import { useEffect, useState, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { todayCivil, addDays, startOfWeek, endOfWeek, isValidCivilDate, formatCivilDate, parseCivilDateParts } from "@/features/timetable/dates";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";
import type {
  CalendarEventResponse,
  CreateCalendarEventRequest,
  UpdateCalendarEventRequest,
} from "@education-template/shared";
import { CALENDAR_EVENT_TYPES } from "@education-template/shared";
import { useCalendarReadGate } from "./calendar-gate";
import { useCalendarWriteGate } from "./calendar-gate";
import { useCalendarEvents, useCreateCalendarEvent, useUpdateCalendarEvent, useDeleteCalendarEvent } from "./use-calendar-events";
import { CalendarMonthView } from "./CalendarMonthView";
import { CalendarWeekView } from "./CalendarWeekView";
import { CalendarDayView } from "./CalendarDayView";
import { CalendarEventFormDialog } from "./CalendarEventFormDialog";
import { mapCalendarError } from "./calendar-error-map";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { getCalendarUpcomingEvents, shiftCalendarMonth } from "./calendar-date-utils";
import { localInputParts } from "@/lib/timezone";
import "./calendar-page.css";

type CalendarView = "month" | "week" | "day";

const VIEWS: CalendarView[] = ["month", "week", "day"];

function CalendarContent() {
  const { t } = useTranslation("navigation");
  const { t: tc } = useTranslation("common");
  const { settings } = useInstitutionSettings();
  const { institutionId, enabled } = useCalendarReadGate();
  const { canWrite } = useCalendarWriteGate();
  const formatters = useInstitutionDateFormatters();

  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<CalendarView>("month");
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    todayCivil(settings.timezone),
  );
  const [eventType, setEventType] = useState("");
  const [formDialog, setFormDialog] = useState<{
    open: boolean;
    mode: "create" | "edit";
    eventId?: string;
    initialEvent?: CalendarEventResponse;
    initialDate?: string;
    initialTime?: string;
  }>({ open: false, mode: "create" });

  // Resolve view and date from search params
  useEffect(() => {
    const rawView = searchParams.get("view");
    const rawDate = searchParams.get("date");

    const resolvedView: CalendarView = rawView && VIEWS.includes(rawView as CalendarView)
      ? (rawView as CalendarView)
      : "month";

    const today = institutionId ? todayCivil(settings.timezone) : todayCivil();
    const resolvedDate = rawDate && isValidCivilDate(rawDate) ? rawDate : today;

    setView(resolvedView);
    setSelectedDate(resolvedDate);
  }, [searchParams, institutionId, settings.timezone]);

  // Update URL when view/date changes
  const navigate = useCallback(
    (newView: CalendarView, newDate: string) => {
      setSearchParams((params) => {
        params.set("view", newView);
        params.set("date", newDate);
        return params;
      });
    },
    [setSearchParams],
  );

  // Week boundaries for week view
  const weekStart = useMemo(() => startOfWeek(selectedDate, settings.weekStartDay), [selectedDate, settings.weekStartDay]);
  const weekEnd = useMemo(() => endOfWeek(selectedDate, settings.weekStartDay), [selectedDate, settings.weekStartDay]);

  // Fetch events for the current view's date range
  const { from, to } = useMemo(() => {
    switch (view) {
      case "month": {
        // Full month + surrounding weeks
        const parts = parseCivilDateParts(selectedDate);
        if (!parts) return { from: todayCivil(settings.timezone), to: addDays(todayCivil(settings.timezone), 35) };
        const firstOfMonth = formatCivilDate(parts.year, parts.month, 1);
        const daysInMonth = new Date(parts.year, parts.month, 0).getDate();
        const lastOfMonth = formatCivilDate(parts.year, parts.month, daysInMonth);
        const gridStart = startOfWeek(firstOfMonth, settings.weekStartDay);
        const gridEnd = endOfWeek(lastOfMonth, settings.weekStartDay);
        return { from: gridStart, to: addDays(gridEnd, 1) }; // to is exclusive
      }
      case "week":
        return { from: weekStart, to: addDays(weekEnd, 1) };
      case "day":
        return { from: selectedDate, to: addDays(selectedDate, 1) };
    }
  }, [view, selectedDate, settings.weekStartDay, settings.timezone]);

  const { data: eventsData, isPending, isError, error, refetch } = useCalendarEvents(from, to, {
    eventType: eventType || undefined,
  });

  const events = eventsData?.calendarEvents ?? [];
  const institutionTimezone = eventsData?.institutionTimezone ?? settings.timezone;
  const upcomingEvents = useMemo(() => {
    return getCalendarUpcomingEvents(events, selectedDate, institutionTimezone, 5);
  }, [events, selectedDate, institutionTimezone]);

  const createMutation = useCreateCalendarEvent();
  const updateMutation = useUpdateCalendarEvent();
  const deleteMutation = useDeleteCalendarEvent();

  const handleCreateEvent = useCallback(
    (date: string, time?: string) => {
      if (!canWrite) return;
      setFormDialog({
        open: true,
        mode: "create",
        initialDate: date,
        initialTime: time,
      });
    },
    [canWrite],
  );

  const handleEditEvent = useCallback(
    (event: CalendarEventResponse) => {
      setFormDialog({
        open: true,
        mode: "edit",
        eventId: event.id,
        initialEvent: event,
        initialDate:
          event.temporalMode === "all_day"
            ? event.allDayStartDate ?? undefined
            : undefined,
      });
    },
    [],
  );

  const handleEventSubmit = useCallback(
    async (
      input: CreateCalendarEventRequest | UpdateCalendarEventRequest,
    ) => {
      if ("temporalMode" in input) {
        await createMutation.mutateAsync(input);
      } else if (formDialog.eventId) {
        await updateMutation.mutateAsync({
          id: formDialog.eventId,
          input,
        });
      }
      setFormDialog({ open: false, mode: "create" });
      void refetch();
    },
    [formDialog, createMutation, updateMutation, refetch],
  );

  const handleDeleteEvent = useCallback(
    async (eventId: string) => {
      await deleteMutation.mutateAsync(eventId);
      setFormDialog({ open: false, mode: "create" });
      void refetch();
    },
    [deleteMutation, refetch],
  );

  if (!enabled) {
    return (
      <div className="text-center py-12 text-gray-500">
        {t("selectInstitution") || "Select an institution to view the calendar"}
      </div>
    );
  }

  if (isPending && !eventsData) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-lg border border-gray-200 bg-white" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
        <p className="text-sm text-gray-600">{mapCalendarError(error)}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          {t("retry") || "Retry"}
        </button>
      </div>
    );
  }

  return (
    <div className="calendar-page campus-page campus-calendar">
      {/* Header with view switcher and navigation */}
      <div className="calendar-toolbar">
        <div className="calendar-toolbar-title">
          <span className="calendar-eyebrow">{tc("calendarWorkspace")}</span>
          <h1 className="text-2xl font-bold text-gray-900">{t("calendar") || "Calendar"}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {view === "month"
              ? formatters.formatDate(selectedDate)
              : view === "week"
              ? <bdi dir="ltr">{formatters.formatDate(weekStart)} – {formatters.formatDate(weekEnd)}</bdi>
              : formatters.formatDate(selectedDate)}
          </p>
        </div>

        <div className="calendar-toolbar-actions">
          {/* View switcher */}
          <div className="calendar-view-control" role="group" aria-label={t("view") || "View"}>
            {VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => { setView(v); navigate(v, selectedDate); }}
                className={[
                  "calendar-view-button",
                  view === v && "is-active",
                ].join(" ")}
                aria-pressed={view === v}
              >
                {t(v) || v.charAt(0).toUpperCase() + v.slice(1)}
              </button>
            ))}
          </div>

          {/* Navigation */}
          <div className="calendar-navigation-control" role="group" aria-label={t("navigation") || "Navigation"}>
            <button
              type="button"
              onClick={() => navigate(view, view === "month" ? shiftCalendarMonth(selectedDate, -1) : view === "week" ? addDays(weekStart, -7) : addDays(selectedDate, -1))}
              className="calendar-nav-button"
              aria-label={t("previous") || "Previous"}
            >
              <svg className="directional-arrow w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </button>
            <button
              type="button"
              onClick={() => navigate(view, todayCivil(settings.timezone))}
              className="calendar-today-button"
            >
              {t("today") || "Today"}
            </button>
            <button
              type="button"
              onClick={() => navigate(view, view === "month" ? shiftCalendarMonth(selectedDate, 1) : view === "week" ? addDays(weekStart, 7) : addDays(selectedDate, 1))}
              className="calendar-nav-button"
              aria-label={t("next") || "Next"}
            >
              <svg className="directional-arrow w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>

          {/* Create event button */}
          {canWrite && <button
            type="button"
            onClick={() => handleCreateEvent(selectedDate)}
            className="calendar-primary-action"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            {t("newEvent") || "New event"}
          </button>}
        </div>
      </div>

      <div className="calendar-workspace">
      <section className="calendar-main-column" aria-label={t("calendar") || "Calendar"}>
      <div className="calendar-filter-row">
        <label htmlFor="calendar-event-filter">{tc("filterByType")}</label>
        <select id="calendar-event-filter" value={eventType} onChange={(event) => setEventType(event.target.value)}>
          <option value="">{tc("allEventTypes")}</option>
          {CALENDAR_EVENT_TYPES.map((type) => <option key={type} value={type}>{tc(type)}</option>)}
        </select>
        <span className="calendar-range-note">
          <bdi dir="auto">{formatters.formatDate(from)} — {formatters.formatDate(addDays(to, -1))}</bdi>
        </span>
      </div>
      {/* Calendar view */}
      <div className="calendar-view-surface">
      {view === "month" && (
        <CalendarMonthView
          events={events}
          selectedDate={selectedDate}
          institutionTimezone={institutionTimezone}
          onDateSelect={(date) => { setSelectedDate(date); navigate("day", date); }}
          onEventClick={handleEditEvent}
          onCreateEvent={handleCreateEvent}
        />
      )}
      {view === "week" && (
        <CalendarWeekView
          events={events}
          selectedDate={selectedDate}
          institutionTimezone={institutionTimezone}
          onDateSelect={(date) => { setSelectedDate(date); navigate("day", date); }}
          onEventClick={handleEditEvent}
          onCreateEvent={handleCreateEvent}
        />
      )}
      {view === "day" && (
        <CalendarDayView
          events={events}
          selectedDate={selectedDate}
          institutionTimezone={institutionTimezone}
          onEventClick={handleEditEvent}
          onCreateEvent={handleCreateEvent}
        />
      )}
      </div>
      </section>
      <aside className="calendar-agenda" aria-labelledby="calendar-agenda-title">
        <div className="calendar-agenda-heading">
          <div>
            <span className="calendar-eyebrow">{tc("calendarAgendaKicker")}</span>
            <h2 id="calendar-agenda-title">{tc("upcomingEvents")}</h2>
          </div>
          <span className="calendar-agenda-count">{upcomingEvents.length}</span>
        </div>
        {upcomingEvents.length ? (
          <ol className="calendar-agenda-list">
            {upcomingEvents.map((event) => {
              const date = event.temporalMode === "all_day"
                ? event.allDayStartDate
                : event.startsAt ? localInputParts(event.startsAt, institutionTimezone).date : "";
              const time = event.temporalMode === "timed" && event.startsAt
                ? localInputParts(event.startsAt, institutionTimezone).time
                : undefined;
              return <li key={event.id}>
                <button type="button" className="calendar-agenda-item" onClick={() => handleEditEvent(event)}>
                  <span className={`calendar-agenda-mark calendar-event--${event.eventType}`} aria-hidden="true" />
                  <span className="calendar-agenda-copy">
                    <strong dir="auto">{event.title}</strong>
                    <span>{date ? formatters.formatDate(date) : ""}{time ? ` · ${time}` : ` · ${tc("allDay")}`}</span>
                    {event.location && <small dir="auto">{event.location}</small>}
                  </span>
                  <svg className="calendar-agenda-chevron directional-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              </li>;
            })}
          </ol>
        ) : (
          <div className="calendar-agenda-empty">
            <span className="calendar-agenda-empty-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1Z" /><path d="m9 14 2 2 4-4" /></svg></span>
            <strong>{tc("noUpcomingEvents")}</strong>
            <p>{tc("calendarAgendaEmptyHint")}</p>
          </div>
        )}
      </aside>
      </div>

      {/* Event form dialog */}
      <CalendarEventFormDialog
        open={formDialog.open}
        onClose={() => setFormDialog({ open: false, mode: "create" })}
        onSubmit={handleEventSubmit}
        onDelete={handleDeleteEvent}
        mode={formDialog.mode}
        eventId={formDialog.eventId}
        initialEvent={formDialog.initialEvent}
        initialDate={formDialog.initialDate}
        institutionTimezone={institutionTimezone}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        submitError={
          createMutation.error
            ? mapCalendarError(createMutation.error)
            : updateMutation.error
              ? mapCalendarError(updateMutation.error)
              : undefined
        }
      />
    </div>
  );
}

/**
 * CalendarPage — entry point wrapped with TanStack Query provider.
 * The parent route already has a QueryClientProvider, but we ensure
 * the calendar keys are properly scoped.
 */
export function CalendarPage(): React.JSX.Element {
  // The app-level QueryClientProvider wraps everything, so we just render content
  return <CalendarContent />;
}