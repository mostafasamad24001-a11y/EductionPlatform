import { z } from "zod";

/**
 * Generic Institution Calendar Events — shared Zod schemas.
 *
 * DOMAIN SEPARATION (permanent):
 * - CalendarEvent = generic institution-owned date/time events
 *   (events, meetings, deadlines, exams, activities, milestones).
 * - Timetable / scheduled_sessions = recurring instructional scheduling.
 *   Timetable rows are NEVER copied into calendar events; assignment
 *   deadlines and assessment dates are NEVER copied either. A later read
 *   model may unify the sources without duplicating rows.
 *
 * TEMPORAL MODES:
 * - "all_day": DATE-ONLY semantics. allDayStartDate / allDayEndDate are
 *   canonical institution-local calendar dates (YYYY-MM-DD) with an
 *   INCLUSIVE-INCLUSIVE contract (mirrors the academic term / year
 *   start_date..end_date convention used across the platform). Dates are
 *   stored as dates and never shifted through UTC.
 * - "timed": instant semantics. The client sends institution-local wall
 *   clock (startDate + startTime + endDate + endTime); the server converts
 *   to canonical UTC instants using the institution's IANA timezone.
 *   The browser timezone is never authoritative.
 *
 * The two modes are mutually exclusive: a payload can never carry
 * contradictory all-day and timed fields (discriminated union + strict).
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isValidCivilDate(dateStr: string): boolean {
  const parts = dateStr.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (month < 1 || month > 12) return false;
  const daysInMonth = new Date(year, month, 0).getDate();
  return day >= 1 && day <= daysInMonth;
}

const civilDateFieldSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine(isValidCivilDate, "Date must be a valid calendar date");

const civilTimeFieldSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM (24-hour)");

/** Calendar range queries are bounded (Month/Week/Day + year-like navigation). */
export const CALENDAR_EVENT_MAX_RANGE_DAYS = 366;

// ---------------------------------------------------------------------------
// Event type / temporal mode
// ---------------------------------------------------------------------------

/**
 * Stable machine-readable event types. Never localized in storage; UI labels
 * are translated separately. A closed, source-backed set — no unbounded
 * user-defined types.
 */
export const CALENDAR_EVENT_TYPES = [
  "general",
  "academic",
  "exam",
  "deadline",
  "meeting",
  "activity",
] as const;

export const calendarEventTypeSchema = z.enum(CALENDAR_EVENT_TYPES);
export const calendarEventTemporalModeSchema = z.enum(["all_day", "timed"]);

export type CalendarEventType = z.infer<typeof calendarEventTypeSchema>;
export type CalendarEventTemporalMode = z.infer<
  typeof calendarEventTemporalModeSchema
>;

// ---------------------------------------------------------------------------
// Create Request (strict, mode-discriminated)
// ---------------------------------------------------------------------------

const calendarEventContentShape = {
  title: z.string().trim().min(1, "Title is required").max(255),
  description: z.string().trim().max(4000).nullable().optional(),
  location: z.string().trim().max(255).nullable().optional(),
  eventType: calendarEventTypeSchema.default("general"),
  academicYearId: z.string().guid().nullable().optional(),
  termId: z.string().guid().nullable().optional(),
};

const allDayTemporalShape = {
  allDayStartDate: civilDateFieldSchema,
  allDayEndDate: civilDateFieldSchema,
};

const timedTemporalShape = {
  startDate: civilDateFieldSchema,
  startTime: civilTimeFieldSchema,
  endDate: civilDateFieldSchema,
  endTime: civilTimeFieldSchema,
};

const createAllDayCalendarEventSchema = z
  .object({
    temporalMode: z.literal("all_day"),
    ...calendarEventContentShape,
    ...allDayTemporalShape,
  })
  .strict();

const createTimedCalendarEventSchema = z
  .object({
    temporalMode: z.literal("timed"),
    ...calendarEventContentShape,
    ...timedTemporalShape,
  })
  .strict();

export const createCalendarEventRequestSchema = z
  .discriminatedUnion("temporalMode", [
    createAllDayCalendarEventSchema,
    createTimedCalendarEventSchema,
  ])
  .superRefine((data, ctx) => {
    if (data.termId && !data.academicYearId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["termId"],
        message: "termId requires academicYearId",
      });
    }
    if (
      data.temporalMode === "all_day" &&
      data.allDayEndDate < data.allDayStartDate
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allDayEndDate"],
        message: "allDayEndDate must be on or after allDayStartDate",
      });
    }
  });

// ---------------------------------------------------------------------------
// Update Request (strict; temporal changes are complete replacements)
// ---------------------------------------------------------------------------

const updateAllDayTemporalSchema = z
  .object({
    temporalMode: z.literal("all_day"),
    ...allDayTemporalShape,
  })
  .strict();

const updateTimedTemporalSchema = z
  .object({
    temporalMode: z.literal("timed"),
    ...timedTemporalShape,
  })
  .strict();

export const updateCalendarEventTemporalSchema = z
  .discriminatedUnion("temporalMode", [
    updateAllDayTemporalSchema,
    updateTimedTemporalSchema,
  ])
  .superRefine((data, ctx) => {
    if (
      data.temporalMode === "all_day" &&
      data.allDayEndDate < data.allDayStartDate
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allDayEndDate"],
        message: "allDayEndDate must be on or after allDayStartDate",
      });
    }
  });

export const updateCalendarEventRequestSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(255).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    location: z.string().trim().max(255).nullable().optional(),
    eventType: calendarEventTypeSchema.optional(),
    academicYearId: z.string().guid().nullable().optional(),
    termId: z.string().guid().nullable().optional(),
    /**
     * Complete replacement of the temporal fields. Changing the temporal
     * mode (all_day <-> timed) requires the full payload for the new mode —
     * the server never infers unsafe conversions from partial input.
     */
    temporal: updateCalendarEventTemporalSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  })
  .refine((data) => !(data.termId && data.academicYearId === null), {
    message: "termId requires an academicYearId",
  });

// ---------------------------------------------------------------------------
// List Query (explicit [from, to) local-date range)
// ---------------------------------------------------------------------------

export const listCalendarEventsQuerySchema = z
  .object({
    /** Inclusive institution-local civil date (YYYY-MM-DD). */
    from: civilDateFieldSchema,
    /** EXCLUSIVE institution-local civil date (YYYY-MM-DD). */
    to: civilDateFieldSchema,
    eventType: calendarEventTypeSchema.optional(),
    academicYearId: z.string().guid().optional(),
    termId: z.string().guid().optional(),
  })
  .strict()
  .refine((data) => data.from < data.to, {
    message: "from must be before to",
  })
  .refine((data) => {
    const [fy, fm, fd] = data.from.split("-").map(Number);
    const [ty, tm, td] = data.to.split("-").map(Number);
    const fromMs = Date.UTC(fy!, fm! - 1, fd!);
    const toMs = Date.UTC(ty!, tm! - 1, td!);
    const diffDays = Math.round((toMs - fromMs) / (1000 * 60 * 60 * 24));
    return diffDays <= CALENDAR_EVENT_MAX_RANGE_DAYS;
  }, {
    message: `Date range must not exceed ${CALENDAR_EVENT_MAX_RANGE_DAYS} calendar days`,
  });

// ---------------------------------------------------------------------------
// Params / Response
// ---------------------------------------------------------------------------

export const calendarEventIdParamsSchema = z.object({
  id: z.string().guid(),
});

export type CalendarEventIdParams = z.infer<typeof calendarEventIdParamsSchema>;

export const calendarEventResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  title: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable(),
  eventType: calendarEventTypeSchema,
  temporalMode: calendarEventTemporalModeSchema,
  /** all_day only — inclusive canonical civil dates. */
  allDayStartDate: z.string().nullable(),
  allDayEndDate: z.string().nullable(),
  /** timed only — canonical UTC instants (ISO-8601). */
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
  academicYearId: z.string().guid().nullable(),
  termId: z.string().guid().nullable(),
  createdByMembershipId: z.string().guid().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const calendarEventListResponseSchema = z.object({
  calendarEvents: z.array(calendarEventResponseSchema),
  /** Echo of the requested [from, to) range. */
  from: z.string(),
  to: z.string(),
  /** Effective institution timezone for interpreting timed instants. */
  institutionTimezone: z.string(),
});

export const calendarEventDeleteResponseSchema = z.object({
  deleted: z.literal(true),
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CreateCalendarEventRequest = z.infer<
  typeof createCalendarEventRequestSchema
>;
export type UpdateCalendarEventRequest = z.infer<
  typeof updateCalendarEventRequestSchema
>;
export type UpdateCalendarEventTemporal = z.infer<
  typeof updateCalendarEventTemporalSchema
>;
export type ListCalendarEventsQuery = z.infer<
  typeof listCalendarEventsQuerySchema
>;
export type CalendarEventResponse = z.infer<
  typeof calendarEventResponseSchema
>;
export type CalendarEventListResponse = z.infer<
  typeof calendarEventListResponseSchema
>;
