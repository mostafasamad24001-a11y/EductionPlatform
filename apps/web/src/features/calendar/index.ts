/**
 * Calendar feature exports — TanStack Query keys, hooks, components, and types.
 *
 * Import from "@education-template/web/features/calendar" (via vitest alias or
 * resolved path in vite.config.ts).
 *
 * Available exports:
 * - calendarKeys: QueryKey factory (events list, detail, timezone)
 * - useCalendarEvents: list events hook
 * - useCalendarEvent: fetch single event hook
 * - useCreateCalendarEvent: create mutation hook
 * - useUpdateCalendarEvent: update mutation hook
 * - useDeleteCalendarEvent: delete mutation hook
 * - useCalendarReadGate: read enable gate
 * - useCalendarWriteGate: write enable gate
 * - CalendarMonthView: month-grid view component
 * - CalendarWeekView: week-grid (time-grid) view component
 * - CalendarDayView: day view (time-grid) component
 * - CalendarEventFormDialog: create/edit event modal
 * - mapCalendarError: error message mapper
 */
export { calendarKeys } from "./calendar-keys";
export {
  useCalendarEvents,
  useCalendarEvent,
  useCreateCalendarEvent,
  useUpdateCalendarEvent,
  useDeleteCalendarEvent,
} from "./use-calendar-events";
export {
  useCalendarReadGate,
  useCalendarWriteGate,
} from "./calendar-gate";
export { CalendarPage } from "./CalendarPage";
export { CalendarMonthView } from "./CalendarMonthView";
export { CalendarWeekView } from "./CalendarWeekView";
export { CalendarDayView } from "./CalendarDayView";
export { CalendarEventFormDialog } from "./CalendarEventFormDialog";
export { mapCalendarError } from "./calendar-error-map";