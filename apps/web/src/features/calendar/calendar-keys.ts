import type { QueryKey } from "@tanstack/react-query";

/**
 * Calendar query key factory.
 *
 * Canonical key structure:
 * ["calendar", institutionId, resource, ...scope]
 *
 * Rules:
 * - EVERY institution-scoped key includes institutionId (tenant dimension).
 * - List keys and detail keys are distinct scopes ("detail" segment + id).
 * - Filtered list keys include a "filtered" segment so they never collide
 *   with unfiltered list keys.
 * - Future mutations can invalidate by prefix, e.g.
 *   calendarKeys.events(inst) invalidates events list AND event details.
 * - Range-bounded queries: the [from, to) window is encoded in the key
 *   so different windows are cached independently.
 */
export const calendarKeys = {
  all: ["calendar"] as const,

  /** Prefix for every event list and detail query in one institution. */
  eventRecords: (institutionId: string): QueryKey => [
    "calendar",
    institutionId,
    "events",
  ],

  /**
   * List calendar events for a given institution within a bounded [from, to) window.
   * The `from` and `to` dates are institution-local civil dates (YYYY-MM-DD).
   * The `to` date is EXCLUSIVE.
   */
  events: (
    institutionId: string,
    from: string,
    to: string,
    filters?: {
      eventType?: string;
      academicYearId?: string;
      termId?: string;
    },
  ): QueryKey => [
    "calendar",
    institutionId,
    "events",
    "list",
    from,
    to,
    filters ?? {},
  ],

  /** Prefix for invalidating every range/filter variant of an event list. */
  eventLists: (institutionId: string): QueryKey => [
    "calendar",
    institutionId,
    "events",
    "list",
  ],

  /**
   * Fetch a single calendar event by ID.
   * Disabled when id is absent.
   */
  event: (institutionId: string, eventId: string): QueryKey => [
    "calendar",
    institutionId,
    "events",
    "detail",
    eventId,
  ],

  /** Current institution timezone (for display formatting). */
  institutionTimezone: (institutionId: string): QueryKey => [
    "calendar",
    institutionId,
    "timezone",
  ],
};