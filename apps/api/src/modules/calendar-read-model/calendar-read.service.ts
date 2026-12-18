import {
  CalendarEventTemporalInvalidError,
  BadRequestError,
} from "../../lib/errors/app-errors.js";
import { assertRangeWithinBounds } from "../calendar-events/calendar-event.timezone.js";
import { calendarEventService } from "../calendar-events/calendar-event.service.js";
import { HolidayService } from "../holidays/holiday.service.js";
import { scheduledSessionRepository } from "../scheduled-sessions/scheduled-session.repository.js";
import type {
  UnifiedCalendarEvent,
  UnifiedCalendarDay,
  UnifiedCalendarWeek,
  UnifiedCalendarMonth,
} from "./calendar-read-types.js";
import type { HolidayResponse } from "../holidays/holiday.validation.js";

const MAX_PROJECTED_SESSIONS = 5_000;

/**
 * Resolved tenant capabilities for a calendar projection.
 *
 * The route derives these only from Phase 2 membership permissions. Student
 * and teacher session visibility is enforced again by the scheduled-session
 * repository using the caller membership; a platform-admin flag is never
 * treated as a tenant permission.
 */
export interface CalendarReadScope {
  membershipId: string;
  canReadAcademicCalendar: boolean;
  canReadTimetable: boolean;
  canManageTimetable: boolean;
}

interface CalendarProjection {
  events: UnifiedCalendarEvent[];
  holidays: HolidayResponse[];
}

function validCivilDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function compareEvents(a: UnifiedCalendarEvent, b: UnifiedCalendarEvent): number {
  return (
    a.start.localeCompare(b.start) ||
    a.end.localeCompare(b.end) ||
    a.source.localeCompare(b.source) ||
    a.id.localeCompare(b.id)
  );
}

function projectCalendarEvent(event: {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  temporalMode: "all_day" | "timed";
  allDayStartDate: string | null;
  allDayEndDate: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
}): UnifiedCalendarEvent {
  if (event.temporalMode === "all_day") {
    if (!event.allDayStartDate || !event.allDayEndDate) {
      throw new CalendarEventTemporalInvalidError(
        "All-day calendar event is missing its date bounds",
      );
    }
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      location: event.location,
      start: event.allDayStartDate,
      end: event.allDayEndDate,
      mode: "all_day",
      source: "calendar",
    };
  }

  if (!event.startsAt || !event.endsAt) {
    throw new CalendarEventTemporalInvalidError(
      "Timed calendar event is missing its canonical instants",
    );
  }
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    location: event.location,
    start: event.startsAt.toISOString(),
    end: event.endsAt.toISOString(),
    mode: "timed",
    source: "calendar",
  };
}

/** Read model — projects authoritative calendar, timetable, and holiday sources. */
export class CalendarReadModel {
  private static async project(
    institutionId: string,
    from: string,
    to: string,
    scope: CalendarReadScope,
  ): Promise<CalendarProjection> {
    if (!validCivilDate(from) || !validCivilDate(to)) {
      throw new CalendarEventTemporalInvalidError("Malformed calendar date");
    }
    assertRangeWithinBounds(from, to);

    const inclusiveSessionEnd = this.addDays(to, -1);
    const [calendarResult, holidays, sessions] = await Promise.all([
      scope.canReadAcademicCalendar
        ? calendarEventService.listCalendarEvents(institutionId, { from, to })
        : Promise.resolve(null),
      HolidayService.listHolidays(institutionId, from, to),
      scope.canReadTimetable
        ? scheduledSessionRepository.listForInstitution(
            institutionId,
            {
              dateFrom: from,
              dateTo: inclusiveSessionEnd,
              status: "scheduled",
              limit: MAX_PROJECTED_SESSIONS,
              offset: 0,
            },
            scope.membershipId,
            scope.canManageTimetable,
          )
        : Promise.resolve([]),
    ]);

    if (sessions.length > MAX_PROJECTED_SESSIONS) {
      throw new BadRequestError(
        "Calendar range contains too many timetable entries",
        "CALENDAR_RESULT_TOO_LARGE",
      );
    }

    const events: UnifiedCalendarEvent[] = [];

    for (const event of calendarResult?.events ?? []) {
      events.push(projectCalendarEvent(event));
    }

    for (const session of sessions) {
      // Scheduled-session dates and times are institution-local civil values;
      // keep them floating instead of shifting them through browser or UTC time.
      events.push({
        id: session.id,
        title: session.subject.name,
        description: session.notes,
        location: session.room?.name ?? session.location,
        start: `${session.date}T${session.startTime}`,
        end: `${session.date}T${session.endTime}`,
        mode: "timed",
        source: "timetable",
      });
    }

    for (const holiday of holidays) {
      events.push({
        id: holiday.id,
        title: holiday.name,
        description: holiday.description,
        start: holiday.start_date,
        end: holiday.end_date,
        mode: "all_day",
        source: "holiday",
      });
    }

    events.sort(compareEvents);
    return { events, holidays };
  }

  /** Get unified events overlapping the half-open civil-date window [from, to). */
  static async getUnifiedEvents(
    institutionId: string,
    from: string,
    to: string,
    scope: CalendarReadScope,
  ): Promise<UnifiedCalendarEvent[]> {
    return (await this.project(institutionId, from, to, scope)).events;
  }

  /** Get source-backed events for one institution-local civil date. */
  static async getUnifiedDay(
    institutionId: string,
    date: string,
    scope: CalendarReadScope,
  ): Promise<UnifiedCalendarDay> {
    if (!validCivilDate(date)) {
      throw new CalendarEventTemporalInvalidError("Malformed calendar date");
    }
    const nextDate = this.addDays(date, 1);
    const projection = await this.project(institutionId, date, nextDate, scope);
    const holidays = projection.holidays.filter(
      (holiday) => holiday.start_date <= date && holiday.end_date >= date,
    );
    return {
      date,
      events: projection.events.filter((event) => event.source !== "holiday"),
      holidays,
      isNonInstructional: holidays.length > 0,
    };
  }

  /**
   * Build a month projection with one bounded query per source, not one
   * holiday query per day. This remains a service helper; no new route is
   * exposed by Phase 5.
   */
  static async getUnifiedMonth(
    institutionId: string,
    month: string,
    scope: CalendarReadScope,
  ): Promise<UnifiedCalendarMonth> {
    const match = /^(\d{4})-(\d{2})$/.exec(month);
    const year = match ? Number(match[1]) : 0;
    const monthNumber = match ? Number(match[2]) : 0;
    if (!match || monthNumber < 1 || monthNumber > 12) {
      throw new CalendarEventTemporalInvalidError(
        "Invalid month format, expected YYYY-MM",
      );
    }
    const from = `${String(year).padStart(4, "0")}-${String(monthNumber).padStart(2, "0")}-01`;
    const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const to = this.addDays(from, daysInMonth);
    const projection = await this.project(institutionId, from, to, scope);
    const weeks: UnifiedCalendarWeek[] = [];
    let currentDays: UnifiedCalendarDay[] = [];

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${String(year).padStart(4, "0")}-${String(monthNumber).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const holidays = projection.holidays.filter(
        (holiday) => holiday.start_date <= date && holiday.end_date >= date,
      );
      const events = projection.events.filter((event) => {
        if (event.source === "holiday") return false;
        const eventDate = event.start.slice(0, 10);
        return eventDate === date;
      });
      currentDays.push({
        date,
        events,
        holidays,
        isNonInstructional: holidays.length > 0,
      });

      if (currentDays.length === 7 || day === daysInMonth) {
        const firstDate = currentDays[0]?.date ?? date;
        while (currentDays.length < 7) {
          currentDays.push({
            date: "",
            events: [],
            holidays: [],
            isNonInstructional: false,
          });
        }
        weeks.push({ weekStart: firstDate, days: currentDays });
        currentDays = [];
      }
    }

    return { month, weeks };
  }

  /** Add days to a Gregorian civil date without host-timezone/DST arithmetic. */
  static addDays(value: string, days: number): string {
    if (!validCivilDate(value) || !Number.isInteger(days)) {
      throw new CalendarEventTemporalInvalidError("Invalid civil date");
    }
    const [year, month, day] = value.split("-").map(Number) as [
      number,
      number,
      number,
    ];
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day + days);
    return [
      String(date.getUTCFullYear()).padStart(4, "0"),
      String(date.getUTCMonth() + 1).padStart(2, "0"),
      String(date.getUTCDate()).padStart(2, "0"),
    ].join("-");
  }
}
