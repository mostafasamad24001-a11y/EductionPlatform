import { useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { localInputParts } from "@/lib/timezone";
import type { CalendarEventResponse } from "@education-template/shared";
import { calendarEventPosition } from "./calendar-date-utils";

interface CalendarDayViewProps {
  events: CalendarEventResponse[];
  selectedDate: string;
  institutionTimezone: string;
  onEventClick: (event: CalendarEventResponse) => void;
  onCreateEvent: (date: string, time?: string) => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);

/**
 * Day view for calendar events (detailed time-grid).
 * Shows all-day events at top, timed events in 30-min slots.
 */
export function CalendarDayView({
  events,
  selectedDate,
  institutionTimezone,
  onEventClick,
  onCreateEvent,
}: CalendarDayViewProps) {
  const { t } = useTranslation("common");

  // Separate all-day and timed events for the selected date
  const { allDayEvents, timedEvents } = useMemo(() => {
    const allDay: CalendarEventResponse[] = [];
    const timed: CalendarEventResponse[] = [];

    for (const event of events) {
      if (event.temporalMode === "all_day") {
        if (
          event.allDayStartDate &&
          event.allDayEndDate &&
          selectedDate >= event.allDayStartDate &&
          selectedDate <= event.allDayEndDate
        ) {
          allDay.push(event);
        }
      } else if (event.startsAt && event.endsAt) {
        const start = localInputParts(event.startsAt, institutionTimezone);
        const end = localInputParts(event.endsAt, institutionTimezone);
        const endsAfterDayStart = end.date > selectedDate || (end.date === selectedDate && end.time !== "00:00");
        if (start.date <= selectedDate && endsAfterDayStart) {
          timed.push(event);
        }
      }
    }

    // Sort timed events by start time
    timed.sort((a, b) => {
      if (!a.startsAt || !b.startsAt) return 0;
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    });

    return { allDayEvents: allDay, timedEvents: timed };
  }, [events, selectedDate, institutionTimezone]);

  const getEventPosition = useCallback(
    (event: CalendarEventResponse) =>
      calendarEventPosition(event.startsAt, event.endsAt, institutionTimezone),
    [institutionTimezone],
  );

  const handleSlotClick = useCallback(
    (hour: number, minute: number = 0) => {
      const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      onCreateEvent(selectedDate, time);
    },
    [onCreateEvent, selectedDate],
  );

  return (
    <div className="calendar-day-view overflow-auto">
      {/* All-day section */}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200">
        <div className="calendar-day-grid">
          {/* Time column */}
          <div className="w-16 p-2 border-e border-gray-100 bg-gray-50">
            <span className="text-xs font-medium text-gray-600">{t("allDay") || "All day"}</span>
          </div>
          {/* All-day events */}
          <div className="relative min-h-24 border-e border-gray-100 p-2">
            <button
              type="button"
              aria-label={t("createAllDayEventOn", { date: selectedDate })}
              onClick={() => onCreateEvent(selectedDate)}
              className="calendar-hit-area absolute inset-0 z-0 w-full"
            />
            {allDayEvents.length > 0 ? (
              <div className="relative z-10 flex flex-wrap gap-2">
                {allDayEvents.map((event) => (
                  <button
                    type="button"
                    key={event.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEventClick(event);
                    }}
                    className={[
                      "calendar-event-button rounded px-3 py-1 text-start text-sm",
                      "hover:opacity-80 transition-opacity",
                      getEventTypeColor(event.eventType),
                    ].join(" ")}
                    dir="auto"
                    title={event.title}
                  >
                    {event.title}
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-gray-400 text-sm italic h-full flex items-center">
                {t("noAllDayEvents") || "No all-day events"}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Time grid with 30-min slots */}
        <div className="calendar-day-grid">
        {/* Time labels */}
        <div className="w-16 border-e border-gray-100 bg-gray-50 sticky top-0 z-10 h-full">
          {HOURS.flatMap((hour) => [
            <div key={`${hour}:00`} className="calendar-half-hour-row relative">
              <span className="calendar-time-label text-xs text-gray-500">
                {String(hour).padStart(2, "0")}:00
              </span>
            </div>,
            <div key={`${hour}:30`} className="calendar-half-hour-row relative">
              <span className="calendar-time-label text-xs text-gray-400">
                {String(hour).padStart(2, "0")}:30
              </span>
            </div>,
          ])}
        </div>

        {/* Event column */}
        <div className="calendar-day-event-column relative">
          {/* 30-min slot grid background */}
          <div className="calendar-day-slot-grid absolute inset-0 grid">
            {Array.from({ length: 48 }).map((_, i) => (
              <button
                type="button"
                key={i}
                aria-label={t("createEventAtTime", {
                  date: selectedDate,
                  time: `${String(Math.floor(i / 2)).padStart(2, "0")}:${(i % 2) * 30 === 0 ? "00" : "30"}`,
                })}
                className="calendar-hit-area w-full border-b border-gray-100"
                onClick={() => handleSlotClick(Math.floor(i / 2), (i % 2) * 30)}
              />
            ))}
          </div>

          {/* Timed events positioned absolutely */}
          {timedEvents.map((event) => {
              const pos = getEventPosition(event);
              const localStartDate = event.startsAt
                ? localInputParts(event.startsAt, institutionTimezone)
                : { date: selectedDate, time: "00:00" };
              const localEndDate = event.endsAt
                ? localInputParts(event.endsAt, institutionTimezone)
                : { date: selectedDate, time: "00:00" };
              const topPx = localStartDate.date < selectedDate ? 0 : pos.top;
              const [endHour, endMinute] = localEndDate.time.split(":").map(Number);
              const bottomPx = localEndDate.date > selectedDate
                ? 1440
                : (endHour ?? 0) * 60 + (endMinute ?? 0);
              const heightPx = Math.max(24, bottomPx - topPx);

              return (
                <button
                  type="button"
                  key={event.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEventClick(event);
                  }}
                  className={[
                    "calendar-event-button absolute inset-x-1 rounded",
                    "hover:opacity-80 transition-opacity shadow-sm z-10",
                    getEventTypeColor(event.eventType),
                  ].join(" ")}
                  dir="auto"
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                  }}
                  title={event.title}
                >
                  <div className="p-2">
                    <div className="font-medium text-sm truncate">{event.title}</div>
                    {event.location && (
                      <div className="text-xs opacity-80 truncate">{event.location}</div>
                    )}
                  </div>
                </button>
              );
          })}

          {/* Empty state */}
          {timedEvents.length === 0 && (
            <div className="calendar-day-empty absolute inset-0 flex items-center justify-center text-gray-400">
              <p className="italic">{t("noTimedEvents") || "No scheduled events"}</p>
            </div>
          )}
        </div>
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