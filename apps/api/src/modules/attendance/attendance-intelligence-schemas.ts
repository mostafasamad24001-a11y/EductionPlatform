import { z } from "zod";

/**
 * Status contribution metadata for debugging and policy lookup.
 * These mirror the statusContributions in attendance-intelligence.service.ts
 * but are exposed via API for transparency.
 */
export const statusContributionSchema = z.object({
  presentCredit: z.number(),
  countsInDenominator: z.boolean(),
  penalizing: z.boolean(),
  description: z.string(),
});

export type StatusContribution = z.infer<typeof statusContributionSchema>;

/** Zod enum for all actual AttendanceStatus values */
export const attendanceStatusEnumSchema = z.enum(["present", "absent", "late", "excused"]);

/** Inferred type */
export type AttendanceStatus = z.infer<typeof attendanceStatusEnumSchema>;

/**
 * Student attendance summary DTO exposed via API.
 *
 * Fields are minimal and source-backed. No peer data, no class distribution,
 * no risk labels (those are Prompt 2+).
 */
export const studentAttendanceSummarySchema = z.object({
  studentId: z.string().guid(),
  scope: z.enum(["offering", "academic_year", "term", "custom_range"]),
  countableSessions: z.number().int().nonnegative(),
  recordedSessions: z.number().int().nonnegative(),
  presentCount: z.number().int().nonnegative(),
  absentCount: z.number().int().nonnegative(),
  lateCount: z.number().int().nonnegative(),
  excusedCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
  attendanceRate: z.number().nullable(),
  absenceRate: z.number().nullable(),
  calculationState: z.enum(["VALID", "NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA"]),
  dateRange: z.object({ from: z.string(), to: z.string() }),
});

export type StudentAttendanceSummary = z.infer<typeof studentAttendanceSummarySchema>;

/**
 * Class attendance summary DTO exposed via API.
 *
 * Contains the weighted aggregate formula note to document whether
 * the class rate is weighted (credits/total) or simple average.
 */
export const classAttendanceSummarySchema = z.object({
  offeringId: z.string().guid(),
  academicYear: z.string(),
  term: z.string().nullable(),
  countableSessions: z.number().int().nonnegative(),
  studentCount: z.number().int().nonnegative(),
  totalAttendanceCredits: z.number(),
  attendanceRate: z.number().nullable(),
  absenceRate: z.number().nullable(),
  formulaNote: z.string(),
  studentSummaries: z.array(studentAttendanceSummarySchema),
});

export type ClassAttendanceSummary = z.infer<typeof classAttendanceSummarySchema>;

/**
 * Attendance intelligence query parameters.
 *
 * Used by TanStack Query keys and API route query validation.
 * No client-supplied totals. No client-supplied attendance rate.
 * No client-supplied counted Session count.
 */
export const attendanceIntelligenceQuerySchema = z
  .object({
    offeringId: z.string().guid(),
    dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    // Query strings arrive as "true"/"false"; Ajv coercion may already have
    // produced a boolean. Accept both, output stays boolean.
    absenceIncludesLate: z
      .union([z.boolean(), z.enum(["true", "false"])])
      .transform((value) => value === true || value === "true")
      .default(false),
  })
  .refine((query) => query.dateFrom <= query.dateTo, {
    message: "dateFrom must be on or before dateTo",
    path: ["dateFrom"],
  });

export type AttendanceIntelligenceQuery = z.infer<typeof attendanceIntelligenceQuerySchema>;

/**
 * Attendance rate calculation request.
 *
 * Used for explicit rate computation API calls.
 * All values are source-derived; client must not supply totals.
 */
export const attendanceRateRequestSchema = z.object({
  records: z.array(z.object({ status: attendanceStatusEnumSchema })),
  countableSessions: z.number().int().nonnegative(),
  absenceIncludesLate: z.boolean().default(false),
});

export type AttendanceRateRequest = z.infer<typeof attendanceRateRequestSchema>;

/**
 * Attendance rate calculation response.
 */
export const attendanceRateResponseSchema = z.object({
  attendanceRate: z.number().nullable(),
  absenceRate: z.number().nullable(),
  calculationState: z.enum(["VALID", "NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA"]),
});

export type AttendanceRateResponse = z.infer<typeof attendanceRateResponseSchema>;

/** No-data state for attendance summary */
export const noDataStateSchema = z.object({
  state: z.enum(["NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA", "VALID_WITH_ZERO_RECORDS"]),
  message: z.string(),
});

export type NoDataState = z.infer<typeof noDataStateSchema>;

/**
 * Phase 8 Prompt 1 (repaired): teacher/class offering summary DTO.
 *
 * Metrics only — no risk labels, no thresholds, no alerts (Prompt 1 absolute
 * separation). Risk labels are served by GET /api/v1/attendance/risk-roster.
 */
export const teacherAttendanceSummarySchema = z.object({
  offeringId: z.string().guid(),
  dateRange: z.object({ from: z.string(), to: z.string() }),
  countableSessions: z.number().int().nonnegative(),
  studentCount: z.number().int().nonnegative(),
  statusCounts: z.object({
    present: z.number().int().nonnegative(),
    absent: z.number().int().nonnegative(),
    late: z.number().int().nonnegative(),
    excused: z.number().int().nonnegative(),
    missing: z.number().int().nonnegative(),
  }),
  attendanceRate: z.number().nullable(),
  absenceRate: z.number().nullable(),
  calculationState: z.enum(["VALID", "NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA"]),
});

export type TeacherAttendanceSummary = z.infer<typeof teacherAttendanceSummarySchema>;

/** Student own-summary query — target identity is server-derived (RBAC in route). */
export const attendanceStudentSummaryQuerySchema = z
  .object({
    studentId: z.string().guid().optional(),
    dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    absenceIncludesLate: z
      .union([z.boolean(), z.enum(["true", "false"])])
      .transform((value) => value === true || value === "true")
      .default(false),
  })
  .refine((query) => query.dateFrom <= query.dateTo, {
    message: "dateFrom must be on or before dateTo",
    path: ["dateFrom"],
  });

/** Class aggregate query — academicYear/term are source names, resolved server-side. */
export const attendanceClassAggregateQuerySchema = z
  .object({
    offeringId: z.string().guid(),
    academicYear: z.string().min(1),
    term: z.string().min(1).optional(),
  })
  .strict();