import { z } from "zod";
import { timezoneSchema } from "./institution-config.schema.js";
import { attendanceStatusSchema } from "./attendance.schema.js";
import { attendanceRiskStateSchema } from "./attendance-risk.schema.js";
import { assignmentStatusSchema } from "./assignment.schema.js";
import {
  assessmentAttemptStatusSchema,
  assessmentStatusSchema,
} from "./assessment.schema.js";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });
const nullableInstant = instant.nullable();

const civilDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) => {
      const [year, month, day] = value.split("-").map(Number);
      if (year === undefined || month === undefined || day === undefined) return false;
      if (month < 1 || month > 12 || day < 1) return false;
      const leap =
        year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
      const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      return day <= monthDays[month - 1]!;
    },
    "Date must be a valid calendar date",
  );

export const reportKeySchema = z.enum([
  "attendance",
  "attendance-own",
  "grades",
  "assignments",
  "assessments",
]);
export type ReportKey = z.infer<typeof reportKeySchema>;

export const reportExportFormatSchema = z.enum(["csv"]);
export type ReportExportFormat = z.infer<typeof reportExportFormatSchema>;

export const staffReportExportKeySchema = z.enum([
  "attendance",
  "grades",
  "assignments",
  "assessments",
]);
export type StaffReportExportKey = z.infer<typeof staffReportExportKeySchema>;

export const reportExportParamsSchema = z
  .object({ reportKey: staffReportExportKeySchema })
  .strict();
export type ReportExportParams = z.infer<typeof reportExportParamsSchema>;

export const reportFilterKeySchema = z.enum([
  "subjectOfferingId",
  "dateRange",
  "search",
  "attemptStatus",
]);

/** Date-only calendar range. `from` and `to` are both inclusive. */
export const reportDateRangeSchema = z
  .object({
    from: civilDateSchema.optional(),
    to: civilDateSchema.optional(),
  })
  .strict()
  .refine((range) => !range.from || !range.to || range.from <= range.to, {
    message: "from must not be after to",
  });
export type ReportDateRange = z.infer<typeof reportDateRangeSchema>;

export const reportSortFieldSchema = z.enum(["studentName", "rowId"]);
export const reportSortDirectionSchema = z.enum(["asc", "desc"]);
export const reportSortSchema = z
  .object({
    field: reportSortFieldSchema,
    direction: reportSortDirectionSchema,
  })
  .strict();
export type ReportSort = z.infer<typeof reportSortSchema>;

export const reportPaginationQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const reportPaginationResponseSchema = z
  .object({
    limit: z.number().int().min(1).max(100),
    offset: z.number().int().min(0).max(10_000),
    hasMore: z.boolean(),
  })
  .strict();

const reportExportQueryShape = {
  format: reportExportFormatSchema,
  locale: z.enum(["en", "ar"]).default("en"),
  subjectOfferingId: uuid,
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  dateFrom: civilDateSchema.optional(),
  dateTo: civilDateSchema.optional(),
  attemptStatus: assessmentAttemptStatusSchema.optional(),
  sortField: reportSortFieldSchema.optional(),
  sortDirection: reportSortDirectionSchema.optional(),
};

export const reportExportQuerySchema = z
  .object(reportExportQueryShape)
  .strict()
  .superRefine((query, context) => {
    if ((query.sortField === undefined) !== (query.sortDirection === undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sortField"],
        message: "sortField and sortDirection must be supplied together",
      });
    }
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateFrom"],
        message: "dateFrom must not be after dateTo",
      });
    }
  });
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;

export const ownAttendanceReportExportQuerySchema = z
  .object({
    format: reportExportFormatSchema,
    locale: z.enum(["en", "ar"]).default("en"),
    subjectOfferingId: uuid,
    dateFrom: civilDateSchema.optional(),
    dateTo: civilDateSchema.optional(),
  })
  .strict()
  .refine((query) => !query.dateFrom || !query.dateTo || query.dateFrom <= query.dateTo, {
    message: "dateFrom must not be after dateTo",
  });
export type OwnAttendanceReportExportQuery = z.infer<typeof ownAttendanceReportExportQuerySchema>;

export const reportAcademicContextSchema = z
  .object({
    academicYear: z
      .object({
        id: uuid,
        name: z.string(),
        startDate: civilDateSchema,
        endDate: civilDateSchema,
        isInstitutionDefault: z.boolean(),
      })
      .strict(),
    term: z
      .object({
        id: uuid,
        name: z.string(),
        startDate: civilDateSchema,
        endDate: civilDateSchema,
      })
      .strict(),
    timezone: timezoneSchema,
  })
  .strict();
export type ReportAcademicContext = z.infer<typeof reportAcademicContextSchema>;

export const reportCatalogItemSchema = z
  .object({
    key: reportKeySchema,
    labelKey: z.string(),
    domain: z.enum(["attendance", "grades", "assignments", "assessments"]),
    audience: z.enum(["staff", "student"]),
    allowedExportFormats: z.array(reportExportFormatSchema),
    supportedFilters: z.array(reportFilterKeySchema),
    supportsSummary: z.boolean(),
    supportsDetails: z.boolean(),
    supportsPagination: z.boolean(),
  })
  .strict();

export const reportCatalogResponseSchema = z
  .object({
    reports: z.array(reportCatalogItemSchema),
  })
  .strict();
export type ReportCatalogResponse = z.infer<typeof reportCatalogResponseSchema>;

const reportExecutionMetadataSchema = z
  .object({
    reportKey: reportKeySchema,
    effectiveContext: reportAcademicContextSchema,
    appliedFilters: z
      .object({
        subjectOfferingId: uuid,
        dateRange: reportDateRangeSchema.optional(),
        search: z.string().max(100).optional(),
        attemptStatus: assessmentAttemptStatusSchema.optional(),
      })
      .strict(),
    sort: reportSortSchema,
    generatedAt: z.string().datetime(),
    pagination: reportPaginationResponseSchema,
  })
  .strict();

// ── GET /api/v1/reports/offerings ────────────────────────────────────────────

export const reportOfferingQuerySchema = z
  .object({
    search: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();
export type ReportOfferingQuery = z.infer<typeof reportOfferingQuerySchema>;

export const reportOfferingV2QuerySchema = z
  .object({
    search: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

const reportOfferingItemSchema = z
  .object({
    subjectOfferingId: uuid,
    subjectName: z.string(),
    termName: z.string(),
    offeringStatus: z.enum(["active", "archived"]),
  })
  .strict();

export const reportOfferingListResponseSchema = z
  .object({
    offerings: z.array(reportOfferingItemSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportOfferingListResponse = z.infer<typeof reportOfferingListResponseSchema>;

const reportOfferingV2ItemSchema = reportOfferingItemSchema.extend({
  academicYearId: uuid,
  academicYearName: z.string(),
});

export const reportOfferingListV2ResponseSchema = z
  .object({
    offerings: z.array(reportOfferingV2ItemSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportOfferingListV2Response = z.infer<typeof reportOfferingListV2ResponseSchema>;

// ── GET /api/v1/reports/attendance ───────────────────────────────────────────

export const reportAttendanceQuerySchema = z
  .object({
    subjectOfferingId: uuid,
    dateFrom: civilDateSchema.optional(),
    dateTo: civilDateSchema.optional(),
    search: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict()
  .refine(
    (data) => {
      if (data.dateFrom && data.dateTo) return data.dateFrom <= data.dateTo;
      return true;
    },
    { message: "dateFrom must not be after dateTo" },
  );
export type ReportAttendanceQuery = z.infer<typeof reportAttendanceQuerySchema>;

export const reportAttendanceV2QuerySchema = z
  .object({
    subjectOfferingId: uuid,
    dateFrom: civilDateSchema.optional(),
    dateTo: civilDateSchema.optional(),
    search: z.string().max(100).optional(),
    sortField: reportSortFieldSchema.default("studentName"),
    sortDirection: reportSortDirectionSchema.default("asc"),
    ...reportPaginationQuerySchema.shape,
  })
  .strict()
  .refine(
    (data) => !data.dateFrom || !data.dateTo || data.dateFrom <= data.dateTo,
    { message: "dateFrom must not be after dateTo" },
  );

const reportAttendanceItemSchema = z
  .object({
    rowId: uuid,
    studentName: z.string(),
    presentCount: z.number().int().min(0),
    absentCount: z.number().int().min(0),
    lateCount: z.number().int().min(0),
    excusedCount: z.number().int().min(0),
    totalRecorded: z.number().int().min(0),
  })
  .strict();

export const reportAttendanceResponseSchema = z
  .object({
    subjectOffering: z.object({ subjectName: z.string(), termName: z.string() }).strict(),
    scheduledSessionCount: z.number().int().min(0),
    items: z.array(reportAttendanceItemSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportAttendanceResponse = z.infer<typeof reportAttendanceResponseSchema>;

export const reportAttendanceV2ResponseSchema = z
  .object({
    ...reportExecutionMetadataSchema.shape,
    reportKey: z.literal("attendance"),
    subjectOffering: z.object({ subjectName: z.string(), termName: z.string() }).strict(),
    countableOfferingSessionCount: z.number().int().min(0),
    summary: z.object({
      countableOfferingSessionCount: z.number().int().min(0),
      eligibleStudentCount: z.number().int().min(0),
      eligibleStudentSessions: z.number().int().min(0),
      recordedStudentSessions: z.number().int().min(0),
      statusCounts: z.object({
        present: z.number().int().min(0),
        absent: z.number().int().min(0),
        late: z.number().int().min(0),
        excused: z.number().int().min(0),
        missing: z.number().int().min(0),
      }).strict(),
      attendanceRate: z.number().nullable(),
      absenceRate: z.number().nullable(),
      calculationState: z.enum(["VALID", "NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA"]),
      currentRisk: z.object({
        safe: z.number().int().min(0),
        atRisk: z.number().int().min(0),
        notEvaluable: z.number().int().min(0),
        evaluatedAt: z.string().datetime(),
      }).strict(),
    }).strict(),
    items: z.array(reportAttendanceItemSchema.extend({
      countableSessions: z.number().int().min(0),
      recordedSessions: z.number().int().min(0),
      missingCount: z.number().int().min(0),
      attendanceRate: z.number().nullable(),
      absenceRate: z.number().nullable(),
      calculationState: z.enum(["VALID", "NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA"]),
      currentRiskState: attendanceRiskStateSchema,
    }).strict()),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportAttendanceV2Response = z.infer<typeof reportAttendanceV2ResponseSchema>;

export const reportAttendanceOwnV2QuerySchema = z
  .object({
    subjectOfferingId: uuid,
    dateFrom: civilDateSchema.optional(),
    dateTo: civilDateSchema.optional(),
    ...reportPaginationQuerySchema.shape,
  })
  .strict()
  .refine((data) => !data.dateFrom || !data.dateTo || data.dateFrom <= data.dateTo, {
    message: "dateFrom must not be after dateTo",
  });
export type ReportAttendanceOwnV2Query = z.infer<typeof reportAttendanceOwnV2QuerySchema>;

export const reportAttendanceOwnV2ResponseSchema = z
  .object({
    reportKey: z.literal("attendance-own"),
    effectiveContext: reportAcademicContextSchema,
    appliedFilters: z.object({
      subjectOfferingId: uuid,
      dateRange: reportDateRangeSchema,
    }).strict(),
    generatedAt: z.string().datetime(),
    pagination: reportPaginationResponseSchema,
    subjectOffering: z.object({ subjectName: z.string(), termName: z.string() }).strict(),
    summary: z.object({
      countableSessions: z.number().int().min(0),
      recordedSessions: z.number().int().min(0),
      presentCount: z.number().int().min(0),
      absentCount: z.number().int().min(0),
      lateCount: z.number().int().min(0),
      excusedCount: z.number().int().min(0),
      missingCount: z.number().int().min(0),
      attendanceRate: z.number().nullable(),
      absenceRate: z.number().nullable(),
      calculationState: z.enum(["VALID", "NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA"]),
      currentRiskState: attendanceRiskStateSchema,
      currentRiskEvaluatedAt: z.string().datetime(),
    }).strict(),
    items: z.array(z.object({
      sessionDate: civilDateSchema,
      startTime: z.string(),
      sessionStatus: z.enum(["scheduled", "cancelled"]),
      status: attendanceStatusSchema,
      subjectName: z.string(),
      subjectCode: z.string().nullable(),
      sessionTypeName: z.string().nullable(),
    }).strict()),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportAttendanceOwnV2Response = z.infer<typeof reportAttendanceOwnV2ResponseSchema>;

// ── GET /api/v1/reports/grades ───────────────────────────────────────────────

export const reportGradeQuerySchema = z
  .object({
    subjectOfferingId: uuid,
    search: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();
export type ReportGradeQuery = z.infer<typeof reportGradeQuerySchema>;

export const reportGradeV2QuerySchema = z
  .object({
    subjectOfferingId: uuid,
    search: z.string().max(100).optional(),
    sortField: reportSortFieldSchema.default("rowId"),
    sortDirection: reportSortDirectionSchema.default("asc"),
    ...reportPaginationQuerySchema.shape,
  })
  .strict();

const reportGradeItemSchema = z
  .object({
    gradeItemId: uuid,
    gradeItemName: z.string(),
    maxPoints: z.string(),
    points: z.string().nullable(),
    percentage: z.number().nullable(),
  })
  .strict();

const reportOverallSchema = z
  .object({
    earnedPoints: z.number(),
    maxPoints: z.number(),
    percentage: z.number(),
  })
  .strict();

const reportGradeRowSchema = z
  .object({
    rowId: uuid,
    studentName: z.string(),
    gradeItems: z.array(reportGradeItemSchema),
    overall: reportOverallSchema.nullable(),
  })
  .strict();

export const reportGradeResponseSchema = z
  .object({
    subjectOffering: z.object({ subjectName: z.string(), termName: z.string() }).strict(),
    items: z.array(reportGradeRowSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportGradeResponse = z.infer<typeof reportGradeResponseSchema>;

export const reportGradeV2ResponseSchema = z
  .object({
    ...reportExecutionMetadataSchema.shape,
    reportKey: z.literal("grades"),
    subjectOffering: z.object({ subjectName: z.string(), termName: z.string() }).strict(),
    items: z.array(reportGradeRowSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportGradeV2Response = z.infer<typeof reportGradeV2ResponseSchema>;

// ── GET /api/v2/reports/assignments ──────────────────────────────────────────

export const reportAssignmentV2QuerySchema = z
  .object({
    subjectOfferingId: uuid,
    search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
    sortField: reportSortFieldSchema.default("studentName"),
    sortDirection: reportSortDirectionSchema.default("asc"),
    ...reportPaginationQuerySchema.shape,
  })
  .strict();
export type ReportAssignmentV2Query = z.infer<typeof reportAssignmentV2QuerySchema>;

export const reportAssignmentV2ItemSchema = z
  .object({
    rowId: z.string().min(1),
    assignmentId: uuid,
    assignmentTitle: z.string(),
    assignmentStatus: assignmentStatusSchema,
    dueAt: nullableInstant,
    offeringEnrollmentId: uuid,
    studentName: z.string().nullable(),
    submissionRecorded: z.boolean(),
    submittedAt: nullableInstant,
    isLate: z.boolean().nullable(),
  })
  .strict();

export const reportAssignmentV2ResponseSchema = z
  .object({
    ...reportExecutionMetadataSchema.shape,
    reportKey: z.literal("assignments"),
    subjectOffering: z.object({ subjectName: z.string(), termName: z.string() }).strict(),
    summary: z
      .object({
        assignmentsRepresented: z.number().int().min(0),
        assignmentStudentRows: z.number().int().min(0),
        submissionRecords: z.number().int().min(0),
      })
      .strict(),
    items: z.array(reportAssignmentV2ItemSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportAssignmentV2Response = z.infer<typeof reportAssignmentV2ResponseSchema>;

// ── GET /api/v2/reports/assessments ──────────────────────────────────────────

export const reportAssessmentV2QuerySchema = z
  .object({
    subjectOfferingId: uuid,
    search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
    attemptStatus: assessmentAttemptStatusSchema.optional(),
    sortField: reportSortFieldSchema.default("studentName"),
    sortDirection: reportSortDirectionSchema.default("asc"),
    ...reportPaginationQuerySchema.shape,
  })
  .strict();
export type ReportAssessmentV2Query = z.infer<typeof reportAssessmentV2QuerySchema>;

export const reportAssessmentV2ItemSchema = z
  .object({
    rowId: uuid,
    assessmentId: uuid,
    assessmentTitle: z.string(),
    assessmentStatus: assessmentStatusSchema,
    offeringEnrollmentId: uuid,
    studentName: z.string().nullable(),
    attemptNumber: z.number().int().min(1),
    status: assessmentAttemptStatusSchema,
    startedAt: instant,
    expiresAt: nullableInstant,
    submittedAt: nullableInstant,
    score: z.number().min(0).nullable(),
    maxScore: z.number().min(0.01).nullable(),
    percentage: z.number().min(0).max(100).nullable(),
  })
  .strict();

export const reportAssessmentV2ResponseSchema = z
  .object({
    ...reportExecutionMetadataSchema.shape,
    reportKey: z.literal("assessments"),
    subjectOffering: z.object({ subjectName: z.string(), termName: z.string() }).strict(),
    summary: z
      .object({
        assessments: z.number().int().min(0),
        attempts: z.number().int().min(0),
        attemptStatuses: z
          .object({
            inProgress: z.number().int().min(0),
            submitted: z.number().int().min(0),
          })
          .strict(),
      })
      .strict(),
    items: z.array(reportAssessmentV2ItemSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();
export type ReportAssessmentV2Response = z.infer<typeof reportAssessmentV2ResponseSchema>;

export const reportCatalogApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportCatalogResponseSchema,
  })
  .strict();

export const reportOfferingListApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportOfferingListResponseSchema,
  })
  .strict();

export const reportAttendanceApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportAttendanceResponseSchema,
  })
  .strict();

export const reportGradeApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportGradeResponseSchema,
  })
  .strict();

export const reportOfferingListV2ApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportOfferingListV2ResponseSchema,
  })
  .strict();

export const reportAttendanceV2ApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportAttendanceV2ResponseSchema,
  })
  .strict();

export const reportAttendanceOwnV2ApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportAttendanceOwnV2ResponseSchema,
  })
  .strict();

export const reportGradeV2ApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportGradeV2ResponseSchema,
  })
  .strict();

export const reportAssignmentV2ApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportAssignmentV2ResponseSchema,
  })
  .strict();

export const reportAssessmentV2ApiResponseSchema = z
  .object({
    success: z.literal(true),
    data: reportAssessmentV2ResponseSchema,
  })
  .strict();
