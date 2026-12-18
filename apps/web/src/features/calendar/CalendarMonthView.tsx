import { useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/features/localization/formatters";
import { addDays, parseCivilDateParts, todayCivil } from "@/features/timetable/dates";
import { localInputParts } from "@/lib/timezone";
import type { CalendarEventResponse } from "@education-template/shared";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";
import { buildCalendarMonthGrid, formatCalendarWeekday } from "./calendar-date-utils";

interface CalendarMonthViewProps {
  events: CalendarEventResponse[];
  selectedDate: string;
  institutionTimezone: string;
  onDateSelect: (date: string) => void;
  onEventClick: (event: CalendarEventResponse) => void;
  onCreateEvent: (date: string) => void;
}

/**
 * Month grid view for calendar events.
 * Pure civil-date arithmetic — no timezone shifts.
 * Uses institution timezone for "today" highlighting.
 */
export function CalendarMonthView({
  events,
  selectedDate,
  institutionTimezone,
  onDateSelect,
  onEventClick,
  onCreateEvent,
}: CalendarMonthViewProps) {
  const { t, i18n } = useTranslation("common");
  const { settings } = useInstitutionSettings();

  // Build month grid for the month containing selectedDate
  const monthGrid = useMemo(
    () => buildCalendarMonthGrid(selectedDate, settings.weekStartDay),
    [selectedDate, settings.weekStartDay],
  );
  const weekdayHeaders = useMemo(() => {
    const sunday = "2024-01-07";
    return Array.from({ length: 7 }, (_, index) =>
      formatCalendarWeekday(addDays(sunday, settings.weekStartDay + index), i18n.resolvedLanguage ?? i18n.language),
    );
  }, [settings.weekStartDay, i18n.language, i18n.resolvedLanguage]);

  // Group events by date for quick lookup
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventResponse[]>();
    for (const event of events) {
      if (event.temporalMode === "all_day") {
        // All-day: inclusive-inclusive range
        if (event.allDayStartDate && event.allDayEndDate) {
          let current = event.allDayStartDate;
          while (current <= event.allDayEndDate) {
            if (!map.has(current)) map.set(current, []);
            map.get(current)!.push(event);
            current = addDays(current, 1);
          }
        }
      } else {
        // Timed: convert UTC to institution local date
        if (event.startsAt) {
          const civilDate = localInputParts(event.startsAt, institutionTimezone).date;
          if (civilDate) {
            if (!map.has(civilDate)) map.set(civilDate, []);
            map.get(civilDate)!.push(event);
          }
        }
      }
    }
    return map;
  }, [events, institutionTimezone]);

  const handleDayClick = useCallback(
    (date: string, e: React.MouseEvent) => {
      e.stopPropagation();
      onDateSelect(date);
    },
    [onDateSelect],
  );

  const handleDayDoubleClick = useCallback(
    (date: string, e: React.MouseEvent) => {
      e.stopPropagation();
      onCreateEvent(date);
    },
    [onCreateEvent],
  );

  const today = todayCivil(institutionTimezone);

  return (
    <div className="calendar-month-view">
      {/* Weekday headers */}
      <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50">
        {weekdayHeaders.map((day, idx) => (
          <div
            key={`${idx}-${day}`}
            className="p-2 text-center text-xs font-semibold text-gray-600"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Month grid */}
      <div className="grid grid-cols-7 gap-0">
        {monthGrid.map((date) => {
          const parts = parseCivilDateParts(date);
          const isCurrentMonth = parts?.month === parseCivilDateParts(selectedDate)?.month;
          const isToday = date === today;
          const isSelected = date === selectedDate;
          const dayEvents = eventsByDate.get(date) ?? [];
          const displayEvents = dayEvents.slice(0, 3);
          const moreCount = dayEvents.length - 3;

          return (
            <div
              key={date}
              className={[
                "relative min-h-[100px] p-1 border-e border-b border-gray-100",
                "hover:bg-gray-50 transition-colors",
                !isCurrentMonth && "bg-gray-25 text-gray-400",
                isToday && "bg-blue-50",
                isSelected && "ring-2 ring-blue-500 bg-white",
              ].join(" ")}
            >
              <button
                type="button"
                aria-label={t("selectCalendarDate", { date })}
                data-calendar-date={date}
                onClick={(e) => handleDayClick(date, e)}
                onDoubleClick={(e) => handleDayDoubleClick(date, e)}
                aria-current={isToday ? "date" : undefined}
                aria-pressed={isSelected}
                className={[
                  "calendar-hit-area absolute inset-0 z-0 w-full p-1 text-start",
                ].join(" ")}
              >
                <span
                  className={[
                    "block text-sm font-medium",
                    isToday && "text-blue-700",
                    isSelected && "text-blue-700",
                    !isCurrentMonth && "text-gray-400",
                  ].join(" ")}
                  aria-hidden="true"
                >
                  {parts ? formatNumber(parts.day) : ""}
                </span>
              </button>

              {displayEvents.map((event) => (
                <button
                  type="button"
                  key={event.id}
                  dir="auto"
                  aria-label={t("openCalendarEvent", { title: event.title })}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEventClick(event);
                  }}
                  className={[
                    "calendar-event-button relative z-10 mt-1 rounded px-1.5 py-0.5 text-start text-xs",
                    "hover:opacity-80 transition-opacity",
                    getEventTypeColor(event.eventType),
                  ].join(" ")}
                  title={event.title}
                >
                  <span className="calendar-event-label">{event.title}</span>
                  <span className="calendar-event-dot" aria-hidden="true" />
                </button>
              ))}

              {moreCount > 0 && (
                <div className="pointer-events-none relative z-10 mt-1 px-1.5 py-0.5 text-xs text-gray-500">
                  {t("calendarMore", { count: moreCount, formattedCount: formatNumber(moreCount) })}
                </div>
              )}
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