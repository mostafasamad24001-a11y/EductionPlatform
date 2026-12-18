import type { ScheduledSessionResponse } from "@education-template/shared";
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { formatCivilDateWithWeekday, formatCivilTime } from "@/features/localization/formatters";
import { addDays } from "./dates";
import { ScheduledSessionCard } from "./ScheduledSessionCard";

type SessionSpan = { session: ScheduledSessionResponse; start: number; end: number };

const compactQuery = "(max-width: 767px)";
function subscribeToViewport(onChange: () => void) {
  const media = window.matchMedia?.(compactQuery);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}
const isCompactViewport = () => window.matchMedia?.(compactQuery).matches ?? false;

function timeInMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Greedy interval coloring gives simultaneous sessions separate usable lanes. */
function layoutDay(items: ScheduledSessionResponse[]): Array<SessionSpan & { lane: number; laneCount: number }> {
  const spans = items.flatMap((session) => {
    const start = timeInMinutes(session.startTime);
    const end = timeInMinutes(session.endTime);
    return start === null || end === null ? [] : [{ session, start, end: Math.max(end, start + 15) }];
  }).sort((a, b) => a.start - b.start || a.end - b.end || a.session.id.localeCompare(b.session.id));
  const laneEnds: number[] = [];
  const assigned = spans.map((span) => {
    let lane = laneEnds.findIndex((end) => end <= span.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = span.end;
    return { ...span, lane };
  });
  const laneCount = Math.max(1, laneEnds.length);
  return assigned.map((span) => ({ ...span, laneCount }));
}

/**
 * Weekly schedule is one paginated range query. Its shared quarter-hour scale
 * positions sessions against a visible time axis; overlapping events receive
 * distinct side-by-side lanes. Mobile keeps the same timeline and focuses one
 * chosen civil day rather than duplicating interactive cards.
 */
export function TimetableAgenda({
  sessions,
  hasMore,
  isFetchingMore,
  onLoadMore,
  onSelect,
  rangeStart,
  rangeEnd,
  anchorDate,
}: {
  sessions: ScheduledSessionResponse[];
  hasMore: boolean;
  isFetchingMore: boolean;
  onLoadMore: () => void;
  onSelect: (sessionId: string) => void;
  rangeStart?: string;
  rangeEnd?: string;
  anchorDate?: string;
}): React.JSX.Element | null {
  const { t, i18n } = useTranslation("timetable");
  const locale = i18n.resolvedLanguage === "ar" ? "ar" : "en";
  const start = rangeStart ?? sessions[0]?.date;
  const end = rangeEnd ?? (start ? addDays(start, 6) : undefined);
  const dates = useMemo(() => {
    if (!start || !end) return [];
    const result: string[] = [];
    for (let day = start; day <= end; day = addDays(day, 1)) result.push(day);
    return result;
  }, [start, end]);
  const compact = useSyncExternalStore(subscribeToViewport, isCompactViewport, () => false);
  const initialDate = anchorDate && dates.includes(anchorDate) ? anchorDate : start ?? "";
  const selectionContext = `${start}:${anchorDate ?? ""}`;
  const [selection, setSelection] = useState({ context: selectionContext, date: initialDate });
  const currentDate = selection.context === selectionContext && dates.includes(selection.date)
    ? selection.date : initialDate;
  const groups = useMemo(() => {
    const result = new Map<string, ScheduledSessionResponse[]>();
    for (const session of sessions) {
      const group = result.get(session.date);
      if (group) group.push(session);
      else result.set(session.date, [session]);
    }
    return result;
  }, [sessions]);
  const spans = sessions.flatMap((session) => {
    const startMinute = timeInMinutes(session.startTime);
    const endMinute = timeInMinutes(session.endTime);
    return startMinute === null || endMinute === null
      ? []
      : [{ start: startMinute, end: Math.max(endMinute, startMinute + 15) }];
  });
  const earliestMinute = spans.reduce((earliest, span) => Math.min(earliest, span.start), Number.POSITIVE_INFINITY);
  const latestMinute = spans.reduce((latest, span) => Math.max(latest, span.end), 0);
  const firstHour = spans.length ? Math.floor(earliestMinute / 60) : 0;
  const lastHour = spans.length ? Math.max(firstHour + 1, Math.ceil(latestMinute / 60)) : 0;
  const slotCount = Math.max(0, (lastHour - firstHour) * 4);
  const hours = Array.from({ length: Math.max(0, lastHour - firstHour) }, (_, index) => firstHour + index);
  const formatHour = (hour: number) => formatCivilTime(`${String(hour).padStart(2, "0")}:00`);

  return (
    <div className="timetable-week">
      {compact ? (
        <div className="timetable-mobile-week">
          <nav className="timetable-day-selector" aria-label={t("header.agenda")}>
            {dates.map((date) => {
              const day = new Date(`${date}T12:00:00`);
              return (
                <button type="button" key={date} aria-pressed={currentDate === date}
                  onClick={() => setSelection({ context: selectionContext, date })}>
                  <span>{day.toLocaleDateString(locale, { weekday: "short" })}</span>
                  <strong>{day.toLocaleDateString(locale, { day: "numeric" })}</strong>
                </button>
              );
            })}
          </nav>
          {groups.get(currentDate)?.length ? (
            <ul className="timetable-daily-agenda">
              {groups.get(currentDate)!.map((session) => (
                <li key={session.id}>
                  <time className="timetable-daily-time" dateTime={`${session.date}T${session.startTime}`}>
                    {formatCivilTime(session.startTime)}
                  </time>
                  <ScheduledSessionCard session={session} onSelect={onSelect} />
                </li>
              ))}
            </ul>
          ) : <p className="timetable-agenda-empty">{t(sessions.length ? "empty.day" : "empty.agenda")}</p>}
        </div>
      ) : sessions.length > 0 ? (
        <div
          className="timetable-week-grid"
          style={{ gridTemplateColumns: "3.65rem repeat(7, minmax(7.5rem, 1fr))" }}
        >
          <div className="timetable-time-corner" aria-hidden="true" />
          {dates.map((date, dayIndex) => {
            const day = new Date(`${date}T12:00:00`);
            return (
              <header
                className={`timetable-week-day${currentDate === date ? " is-current" : ""}`}
                key={date}
                style={{ gridColumn: dayIndex + 2, gridRow: 1 }}
              >
                <span>{day.toLocaleDateString(locale, { weekday: "short" })}</span>
                <strong>{day.toLocaleDateString(locale, { day: "numeric" })}</strong>
              </header>
            );
          })}
          <div
            className="timetable-hour-axis"
            aria-label={t("header.agenda")}
            style={{ gridColumn: 1, gridRow: 2, gridTemplateRows: `repeat(${slotCount}, 1.3rem)` }}
          >
            {hours.map((hour, index) => (
              <span key={hour} style={{ gridRow: `${index * 4 + 1} / span 4` }}>{formatHour(hour)}</span>
            ))}
          </div>
          {dates.map((date, dayIndex) => {
            const dayItems = groups.get(date) ?? [];
            const laidOut = layoutDay(dayItems);
            return (
              <section
                className={`timetable-week-column${currentDate === date ? " is-current" : ""}`}
                key={date}
                aria-label={formatCivilDateWithWeekday(date, locale)}
                role={dayItems.length ? "group" : undefined}
                style={{
                  gridColumn: dayIndex + 2,
                  gridRow: 2,
                  gridTemplateRows: `repeat(${slotCount}, 1.3rem)`,
                }}
              >
                {dayItems.length === 0 ? <span className="timetable-week-empty" style={{ gridRow: `1 / span ${slotCount}` }}>{t("empty.day")}</span> : null}
                {laidOut.map(({ session, start: startMinute, end: endMinute, lane, laneCount }) => {
                  const startSlot = Math.max(0, Math.floor((startMinute - firstHour * 60) / 15));
                  const durationSlots = Math.max(1, Math.ceil((endMinute - startMinute) / 15));
                  const laneWidth = 100 / laneCount;
                  const cardStyle: CSSProperties = {
                    gridRow: `${startSlot + 1} / span ${durationSlots}`,
                    marginInlineStart: `${lane * laneWidth}%`,
                    marginInlineEnd: `${(laneCount - lane - 1) * laneWidth}%`,
                  };
                  return (
                    <ScheduledSessionCard
                      key={session.id}
                      session={session}
                      onSelect={onSelect}
                      className="scheduled-session-card--compact scheduled-session-card--timed"
                      style={cardStyle}
                    />
                  );
                })}
              </section>
            );
          })}
        </div>
      ) : null}
      {!compact && sessions.length === 0 ? <p className="timetable-agenda-empty">{t("empty.agenda")}</p> : null}
      {hasMore ? (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={isFetchingMore}
          className="mt-2 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60"
        >
          {isFetchingMore ? t("empty.loadingMore") : t("empty.loadMore")}
        </button>
      ) : null}
    </div>
  );
}
