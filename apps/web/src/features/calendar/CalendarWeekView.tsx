import { useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/features/localization/formatters";
import { addDays, parseCivilDateParts, startOfWeek, endOfWeek, todayCivil } from "@/features/timetable/dates";
import { localInputParts } from "@/lib/timezone";
import type { CalendarEventResponse } from "@education-template/shared";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";
import { calendarEventPosition, formatCalendarWeekday } from "./calendar-date-utils";

interface CalendarWeekViewProps {
  events: CalendarEventResponse[];
  selectedDate: string;
  institutionTimezone: string;
  onDateSelect: (date: string) => void;
  onEventClick: (event: CalendarEventResponse) => void;
  onCreateEvent: (date: string, time?: string) => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);

/**
 * Week view for calendar events (time-grid).
 * Shows all-day events at top, timed events in hour slots.
 */
export function CalendarWeekView({
  events,
  selectedDate,
  institutionTimezone,
  onDateSelect,
  onEventClick,
  onCreateEvent,
}: CalendarWeekViewProps) {
  const { t, i18n } = useTranslation("common");
  const { settings } = useInstitutionSettings();

  // Week boundaries
  const weekStart = useMemo(() => startOfWeek(selectedDate, settings.weekStartDay), [selectedDate, settings.weekStartDay]);
  const weekEnd = useMemo(() => endOfWeek(selectedDate, settings.weekStartDay), [selectedDate, settings.weekStartDay]);
  const weekDays = useMemo(() => {
    const days: string[] = [];
    let current = weekStart;
    while (current <= weekEnd) {
      days.push(current);
      current = addDays(current, 1);
    }
    return days;
  }, [weekStart, weekEnd]);

  // Separate all-day and timed events
  const { allDayEvents, timedEventsByDay } = useMemo<{
    allDayEvents: CalendarEventResponse[];
    timedEventsByDay: Map<string, CalendarEventResponse[]>;
  }>(() => {
    const allDay: CalendarEventResponse[] = [];
    const timedByDay = new Map<string, CalendarEventResponse[]>();

    for (const event of events) {
      if (event.temporalMode === "all_day") {
        if (event.allDayStartDate && event.allDayEndDate) {
          let current = event.allDayStartDate;
          while (current <= event.allDayEndDate) {
            if (current >= weekStart && current <= weekEnd) {
              allDay.push(event);
            }
            current = addDays(current, 1);
          }
        }
      } else if (event.startsAt) {
        const civilDate = localInputParts(event.startsAt, institutionTimezone).date;
        if (civilDate && civilDate >= weekStart && civilDate <= weekEnd) {
          if (!timedByDay.has(civilDate)) timedByDay.set(civilDate, []);
          timedByDay.get(civilDate)!.push(event);
        }
      }
    }

    return { allDayEvents: allDay, timedEventsByDay: timedByDay };
  }, [events, weekStart, weekEnd, institutionTimezone]);

  const today = todayCivil(institutionTimezone);

  const getEventPosition = useCallback(
    (event: CalendarEventResponse) =>
      calendarEventPosition(event.startsAt, event.endsAt, institutionTimezone),
    [institutionTimezone],
  );

  const handleSlotClick = useCallback(
    (date: string, hour: number) => {
      const time = `${String(hour).padStart(2, "0")}:00`;
      onCreateEvent(date, time);
    },
    [onCreateEvent],
  );

  const handleAllDayClick = useCallback(
    (date: string) => {
      onCreateEvent(date);
    },
    [onCreateEvent],
  );

  return (
    <div className="calendar-week-view overflow-auto">
      {/* All-day row */}
      <div className="calendar-weekday-band sticky top-0 z-10">
        <div className="calendar-week-grid">
          {/* Time column */}
          <div className="calendar-time-gutter p-2">
            <span className="text-xs font-medium text-gray-600">{t("allDay") || "All day"}</span>
          </div>
          {/* Day columns */}
          {weekDays.map((date) => {
            const parts = parseCivilDateParts(date);
            const isToday = date === today;
            const dayEvents = allDayEvents.filter((e) => {
              if (!e.allDayStartDate || !e.allDayEndDate) return false;
              return date >= e.allDayStartDate && date <= e.allDayEndDate;
            });

            return (
              <div
                key={date}
                className={[
                  "relative min-h-24 p-1 border-e border-gray-100",
                  isToday && "calendar-day--today",
                ].join(" ")}
              >
                <button
                  type="button"
                  aria-label={t("createAllDayEventOn", { date })}
                  onClick={() => handleAllDayClick(date)}
                  className="calendar-hit-area absolute inset-0 z-0 w-full"
                />
                <div className="relative z-10 mb-1 flex items-start justify-between">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDateSelect(date);
                    }}
                    className={["text-sm font-medium", isToday && "text-blue-700"].join(" ")}
                  >
                    {formatCalendarWeekday(date, i18n.resolvedLanguage ?? i18n.language)}
                  </button>
                  <span className={["text-sm", isToday && "calendar-date--today"].join(" ")}>{parts ? formatNumber(parts.day) : ""}</span>
                </div>
                <div className="space-y-1">
                  {dayEvents.slice(0, 2).map((event) => (
                    <button
                      type="button"
                      key={event.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEventClick(event);
                      }}
                      className={[
                        "calendar-event-button relative z-10 rounded px-1.5 py-0.5 text-start text-xs",
                        "hover:opacity-80 transition-opacity",
                        getEventTypeColor(event.eventType),
                      ].join(" ")}
                      dir="auto"
                      title={event.title}
                    >
                      {event.title}
                    </button>
                  ))}
                  {dayEvents.length > 2 && (
                    <div className="pointer-events-none relative z-10 px-1.5 py-0.5 text-xs text-gray-500">
                      {t("calendarMore", { count: dayEvents.length - 2, formattedCount: formatNumber(dayEvents.length - 2) })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Time grid */}
      <div className="calendar-week-grid">
        {/* Time labels */}
          <div className="calendar-time-gutter">
          {HOURS.map((hour) => (
              <div key={hour} className="calendar-hour-row relative">
              <span className="calendar-time-label text-xs text-gray-500">
                {String(hour).padStart(2, "0")}:00
              </span>
            </div>
          ))}
        </div>

        {/* Day columns with time slots */}
        {weekDays.map((date) => {
          const isToday = date === today;
          const dayTimedEvents = timedEventsByDay.get(date) ?? [];

          return (
            <div
              key={date}
              className={[
                "relative border-e border-gray-100",
                isToday && "calendar-day--today",
              ].join(" ")}
            >
              {/* Hour slots */}
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="calendar-hour-row relative"
                >
                  <button
                    type="button"
                    aria-label={t("createEventAtTime", {
                      date,
                      time: `${String(hour).padStart(2, "0")}:00`,
                    })}
                    onClick={() => handleSlotClick(date, hour)}
                    className="calendar-hit-area absolute inset-0 z-0 w-full"
                  />
                  {/* Events in this hour */}
                  {dayTimedEvents
                    .filter((event) => {
                      const pos = getEventPosition(event);
                      return pos.top <= hour * 60 + 59 && pos.top + pos.height > hour * 60;
                    })
                    .map((event) => {
                      const pos = getEventPosition(event);
                      const segmentStart = Math.max(pos.top, hour * 60);
                      const segmentEnd = Math.min(pos.top + pos.height, (hour + 1) * 60);
                      const eventTop = segmentStart - hour * 60;
                      const eventHeight = segmentEnd - segmentStart;

                      return (
                        <button
                          type="button"
                          key={event.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onEventClick(event);
                          }}
                          className={[
                            "calendar-event-button absolute inset-x-1 rounded text-start",
                            "hover:opacity-80 transition-opacity z-10",
                            getEventTypeColor(event.eventType),
                          ].join(" ")}
                          dir="auto"
                          style={{
                            top: `${eventTop}px`,
                            height: `${eventHeight}px`,
                          }}
                          title={event.title}
                        >
                          <div className="px-1 py-0.5 text-xs font-medium truncate">
                            {event.title}
                          </div>
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function getEventTypeColor(eventType: string): string {
  switch (eventType) {
    case "exam":
      return "calendar-event--exam";
    case "deadline":
      return "calendar-event--deadline";
    case "meeting":
      return "calendar-event--meeting";
    case "academic":
      return "calendar-event--academic";
    case "activity":
      return "calendar-event--activity";
    default:
      return "calendar-event--general";
  }
}