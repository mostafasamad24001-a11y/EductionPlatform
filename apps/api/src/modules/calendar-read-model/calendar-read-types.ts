/** Unified calendar event — source-typed, read-model only. */
export type CalendarEventSource = "calendar" | "timetable" | "holiday";

import { HolidayResponse } from "../holidays/holiday.validation.js";

/** Unified event for display — normalized shape from all sources. */
export interface UnifiedCalendarEvent {
  id: string;
  title: string;
  description: string | null;
  start: string;     // ISO date or datetime depending on mode
  end: string;       // ISO date or datetime depending on mode
  mode: "all_day" | "timed";
  source: CalendarEventSource;
  color?: string;
  location?: string | null;
}

/** Month view day cell — normalized from all sources. */
export interface UnifiedCalendarDay {
  date: string;      // YYYY-MM-DD
  events: UnifiedCalendarEvent[];
  holidays: HolidayResponse[];
  isNonInstructional: boolean;
}

/** Week view cell — normalized from all sources. */
export interface UnifiedCalendarWeek {
  weekStart: string; // YYYY-MM-DD
  days: UnifiedCalendarDay[];
}

/** Month view — normalized from all sources. */
export interface UnifiedCalendarMonth {
  month: string;     // YYYY-MM
  weeks: UnifiedCalendarWeek[];
}