import { z } from "zod";
import { roomSummarySchema } from "./room.schema.js";
import { sessionTypeSummarySchema } from "./session-type.schema.js";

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

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export const scheduledSessionStatusSchema = z.enum(["scheduled", "cancelled"]);

// ---------------------------------------------------------------------------
// Create Request
// ---------------------------------------------------------------------------

export const createScheduledSessionRequestSchema = z.object({
  subjectOfferingId: z.string().guid(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
    .refine(isValidCivilDate, "Date must be a valid calendar date"),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM (24-hour)"),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM (24-hour)"),
  teacherMembershipIds: z.array(z.string().guid()).max(10).optional(),
  roomId: z.string().guid().nullable().optional(),
  sessionTypeId: z.string().guid().nullable().optional(),
  location: z.string().max(255).trim().nullable().optional(),
  notes: z.string().max(2000).trim().nullable().optional(),
});

// ---------------------------------------------------------------------------
// Update Request
// ---------------------------------------------------------------------------

export const updateScheduledSessionRequestSchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
      .refine(isValidCivilDate, "Date must be a valid calendar date")
      .optional(),
    startTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM (24-hour)")
      .optional(),
    endTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM (24-hour)")
      .optional(),
    teacherMembershipIds: z.array(z.string().guid()).max(10).optional(),
    roomId: z.string().guid().nullable().optional(),
    sessionTypeId: z.string().guid().nullable().optional(),
    location: z.string().max(255).trim().nullable().optional(),
    notes: z.string().max(2000).trim().nullable().optional(),
    status: scheduledSessionStatusSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

// ---------------------------------------------------------------------------
// List Query
// ---------------------------------------------------------------------------

export const listScheduledSessionsQuerySchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
      .refine(isValidCivilDate, "Date must be a valid calendar date")
      .optional(),
    dateFrom: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
      .refine(isValidCivilDate, "Date must be a valid calendar date")
      .optional(),
    dateTo: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
      .refine(isValidCivilDate, "Date must be a valid calendar date")
      .optional(),
    subjectOfferingId: z.string().guid().optional(),
    academicCohortId: z.string().guid().optional(),
    teacherMembershipId: z.string().guid().optional(),
    status: scheduledSessionStatusSchema.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .refine(
    (data) => {
      const hasDate = data.date !== undefined;
      const hasRange = data.dateFrom !== undefined || data.dateTo !== undefined;
      if (!hasDate && !hasRange) return false;
      if (hasDate && hasRange) return false;
      if (hasRange && (data.dateFrom === undefined || data.dateTo === undefined))
        return false;
      return true;
    },
    {
      message:
        "Either date or both dateFrom and dateTo must be provided, but not both",
    },
  )
  .refine(
    (data) => {
      if (data.dateFrom !== undefined && data.dateTo !== undefined) {
        return data.dateFrom <= data.dateTo;
      }
      return true;
    },
    { message: "dateFrom must be before or equal to dateTo" },
  )
  .refine(
    (data) => {
      if (data.dateFrom !== undefined && data.dateTo !== undefined) {
        const from = new Date(data.dateFrom);
        const to = new Date(data.dateTo);
        const diffDays = Math.ceil(
          (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24),
        );
        return diffDays <= 89;
      }
      return true;
    },
    { message: "Date range must not exceed 90 calendar days" },
  );

// ---------------------------------------------------------------------------
// Response
// ---------------------------------------------------------------------------

export const scheduledSessionTeacherSchema = z.object({
  membershipId: z.string().guid(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export const scheduledSessionSubjectSchema = z.object({
  id: z.string().guid(),
  code: z.string().nullable(),
  name: z.string(),
});

export const scheduledSessionCohortSchema = z.object({
  id: z.string().guid(),
  name: z.string(),
});

export const scheduledSessionTermSchema = z.object({
  id: z.string().guid(),
  name: z.string(),
});

export const scheduledSessionAcademicYearSchema = z.object({
  id: z.string().guid(),
  name: z.string(),
});

export const scheduledSessionResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  subjectOfferingId: z.string().guid(),
  date: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  roomId: z.string().guid().nullable(),
  room: roomSummarySchema.nullable(),
  sessionTypeId: z.string().guid().nullable(),
  sessionType: sessionTypeSummarySchema.nullable(),
  location: z.string().nullable(),
  notes: z.string().nullable(),
  status: scheduledSessionStatusSchema,
  subject: scheduledSessionSubjectSchema,
  cohort: scheduledSessionCohortSchema,
  term: scheduledSessionTermSchema,
  academicYear: scheduledSessionAcademicYearSchema,
  teachers: z.array(scheduledSessionTeacherSchema),
  recurrenceOrigin: z.object({
    recurrenceRuleId: z.string().guid(),
    occurrenceDate: z.string(),
    originalStartTime: z.string(),
    originalEndTime: z.string(),
  }).nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

// ---------------------------------------------------------------------------
// List Response
// ---------------------------------------------------------------------------

export const scheduledSessionListResponseSchema = z.object({
  scheduledSessions: z.array(scheduledSessionResponseSchema),
  limit: z.number(),
  offset: z.number(),
  hasMore: z.boolean(),
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CreateScheduledSessionRequest = z.infer<
  typeof createScheduledSessionRequestSchema
>;
export type UpdateScheduledSessionRequest = z.infer<
  typeof updateScheduledSessionRequestSchema
>;
export type ListScheduledSessionsQuery = z.infer<
  typeof listScheduledSessionsQuerySchema
>;
export type ScheduledSessionResponse = z.infer<
  typeof scheduledSessionResponseSchema
>;
export type ScheduledSessionListResponse = z.infer<
  typeof scheduledSessionListResponseSchema
>;
