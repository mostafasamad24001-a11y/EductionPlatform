import {
  addDays,
  endOfWeek,
  formatCivilDate,
  parseCivilDateParts,
  startOfWeek,
} from "@/features/timetable/dates";

/** Return the month grid in chronological order, aligned to the institution's week start. */
export function buildCalendarMonthGrid(
  selectedDate: string,
  weekStartDay: number,
): string[] {
  const parts = parseCivilDateParts(selectedDate);
  if (!parts) return [];

  const first = formatCivilDate(parts.year, parts.month, 1);
  const last = formatCivilDate(
    parts.year,
    parts.month,
    new Date(parts.year, parts.month, 0).getDate(),
  );
  const gridStart = startOfWeek(first, weekStartDay);
  const gridEnd = endOfWeek(last, weekStartDay);
  const days: string[] = [];

  for (let date = gridStart; date <= gridEnd; date = addDays(date, 1)) {
    days.push(date);
  }
  return days;
}

/** Shift a civil date by whole months, clamping the day to the target month. */
export function shiftCalendarMonth(value: string, offset: number): string {
  const parts = parseCivilDateParts(value);
  if (!parts) return value;

  const monthIndex = parts.year * 12 + parts.month - 1 + offset;
  const year = Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12 + 1;
  const lastDay = new Date(year, month, 0).getDate();
  return formatCivilDate(year, month, Math.min(parts.day, lastDay));
}

/** Use one minute per pixel so event positioning matches a 60px hour row. */
export function calendarEventPosition(
  startsAt: string | null,
  endsAt: string | null,
  timezone: string,
): { top: number; height: number } {
  if (!startsAt || !endsAt) return { top: 0, height: 60 };

  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return { top: 0, height: 60 };
  }

  let hour = start.getUTCHours();
  let minute = start.getUTCMinutes();
  try {
    const localTime = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(start);
    hour = Number(localTime.find((part) => part.type === "hour")?.value);
    minute = Number(localTime.find((part) => part.type === "minute")?.value);
  } catch {
    // A stale/unusable institution timezone should not make the calendar blank.
  }
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return { top: 0, height: 60 };
  }

  const duration = (end.getTime() - start.getTime()) / 60_000;
  return {
    top: hour * 60 + minute,
    height: Math.max(30, Number.isFinite(duration) ? duration : 30),
  };
}

export function formatCalendarWeekday(date: string, locale: string): string {
  const value = new Date(`${date}T12:00:00Z`);
  try {
    return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(value);
  } catch {
    return new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(value);
  }
}

/** Convert an event to its institution-local civil start date without shifting all-day dates. */
export function calendarEventStartDate(
  event: {
    temporalMode: "all_day" | "timed";
    allDayStartDate?: string | null;
    startsAt?: string | null;
  },
  timezone: string,
): string | undefined {
  if (event.temporalMode === "all_day") return event.allDayStartDate ?? undefined;
  if (!event.startsAt) return undefined;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(event.startsAt));
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return values.year && values.month && values.day
      ? `${values.year}-${values.month}-${values.day}`
      : undefined;
  } catch {
    return undefined;
  }
}

/** Upcoming list is strictly derived from the already-loaded bounded query window. */
export function getCalendarUpcomingEvents<T extends {
  temporalMode: "all_day" | "timed";
  allDayStartDate?: string | null;
  startsAt?: string | null;
}>(events: T[], today: string, timezone: string, limit = 5): T[] {
  return events
    .filter((event) => {
      const startDate = calendarEventStartDate(event, timezone);
      return Boolean(startDate && startDate >= today);
    })
    .sort((a, b) => {
      const aDate = calendarEventStartDate(a, timezone) ?? "";
      const bDate = calendarEventStartDate(b, timezone) ?? "";
      return aDate.localeCompare(bDate) || (a.startsAt ?? "").localeCompare(b.startsAt ?? "");
    })
    .slice(0, limit);
}
