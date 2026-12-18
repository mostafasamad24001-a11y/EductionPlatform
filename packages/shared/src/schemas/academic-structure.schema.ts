import { z } from "zod";

// ---------------------------------------------------------------------------
// Common schemas
// ---------------------------------------------------------------------------

export const academicStatusSchema = z.enum(["active", "archived"]);

function isValidAcademicDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31, leapYear ? 29 : 28, 31, 30, 31, 30,
    31, 31, 30, 31, 30, 31,
  ];
  return day <= (daysInMonth[month - 1] ?? 0);
}

const academicDateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine(isValidAcademicDate, "Date must be a valid calendar date");

export const academicIdParamSchema = z.object({
  id: z.string().guid("Invalid academic resource ID"),
});

// ---------------------------------------------------------------------------
// Academic Years — /api/v1/academic-years
// ---------------------------------------------------------------------------

export const createAcademicYearRequestSchema = z.object({
  name: z.string().min(1).max(255),
  startDate: academicDateSchema,
  endDate: academicDateSchema,
  status: academicStatusSchema.optional(),
}).refine((data) => data.startDate < data.endDate, {
  path: ["endDate"],
  message: "Academic year end date must be after its start date",
});

export type CreateAcademicYearRequest = z.infer<typeof createAcademicYearRequestSchema>;

export const updateAcademicYearRequestSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  startDate: academicDateSchema.optional(),
  endDate: academicDateSchema.optional(),
  status: academicStatusSchema.optional(),
}).refine((data) =>
  data.startDate === undefined ||
  data.endDate === undefined ||
  data.startDate < data.endDate,
{
  path: ["endDate"],
  message: "Academic year end date must be after its start date",
});

export type UpdateAcademicYearRequest = z.infer<typeof updateAcademicYearRequestSchema>;

export const academicYearResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  status: academicStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type AcademicYearResponse = z.infer<typeof academicYearResponseSchema>;

export const academicYearListResponseSchema = z.object({
  academicYears: z.array(academicYearResponseSchema),
});

// ---------------------------------------------------------------------------
// Academic Terms — /api/v1/academic-terms
// ---------------------------------------------------------------------------

export const createAcademicTermRequestSchema = z.object({
  academicYearId: z.string().guid(),
  sequence: z.number().int().min(1),
  name: z.string().min(1).max(255),
  startDate: academicDateSchema,
  endDate: academicDateSchema,
  status: academicStatusSchema.optional(),
}).refine((data) => data.startDate <= data.endDate, {
  path: ["endDate"],
  message: "Term end date cannot be before its start date",
});

export type CreateAcademicTermRequest = z.infer<typeof createAcademicTermRequestSchema>;

export const updateAcademicTermRequestSchema = z.object({
  academicYearId: z.string().guid().optional(),
  sequence: z.number().int().min(1).optional(),
  name: z.string().min(1).max(255).optional(),
  startDate: academicDateSchema.optional(),
  endDate: academicDateSchema.optional(),
  status: academicStatusSchema.optional(),
}).refine((data) =>
  data.startDate === undefined ||
  data.endDate === undefined ||
  data.startDate <= data.endDate,
{
  path: ["endDate"],
  message: "Term end date cannot be before its start date",
});

export type UpdateAcademicTermRequest = z.infer<typeof updateAcademicTermRequestSchema>;

export const academicTermResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  academicYearId: z.string().guid(),
  sequence: z.number(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  status: academicStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type AcademicTermResponse = z.infer<typeof academicTermResponseSchema>;

export const academicTermListResponseSchema = z.object({
  academicTerms: z.array(academicTermResponseSchema),
});

// ---------------------------------------------------------------------------
// Academic Programs — /api/v1/academic-programs
// ---------------------------------------------------------------------------

export const createAcademicProgramRequestSchema = z.object({
  code: z.string().min(1).max(50).nullable().optional(),
  name: z.string().min(1).max(255),
  description: z.string().nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type CreateAcademicProgramRequest = z.infer<typeof createAcademicProgramRequestSchema>;

export const updateAcademicProgramRequestSchema = z.object({
  code: z.string().min(1).max(50).nullable().optional(),
  name: z.string().min(1).max(255).optional(),
  description: z.string().nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type UpdateAcademicProgramRequest = z.infer<typeof updateAcademicProgramRequestSchema>;

export const academicProgramResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  code: z.string().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  status: academicStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type AcademicProgramResponse = z.infer<typeof academicProgramResponseSchema>;

export const academicProgramListResponseSchema = z.object({
  academicPrograms: z.array(academicProgramResponseSchema),
});

// ---------------------------------------------------------------------------
// Academic Levels — /api/v1/academic-levels
// ---------------------------------------------------------------------------

export const createAcademicLevelRequestSchema = z.object({
  academicProgramId: z.string().guid(),
  sequence: z.number().int().min(1),
  name: z.string().min(1).max(255),
  description: z.string().nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type CreateAcademicLevelRequest = z.infer<typeof createAcademicLevelRequestSchema>;

export const updateAcademicLevelRequestSchema = z.object({
  academicProgramId: z.string().guid().optional(),
  sequence: z.number().int().min(1).optional(),
  name: z.string().min(1).max(255).optional(),
  description: z.string().nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type UpdateAcademicLevelRequest = z.infer<typeof updateAcademicLevelRequestSchema>;

export const academicLevelResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  academicProgramId: z.string().guid(),
  sequence: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  status: academicStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type AcademicLevelResponse = z.infer<typeof academicLevelResponseSchema>;

export const academicLevelListResponseSchema = z.object({
  academicLevels: z.array(academicLevelResponseSchema),
});

// ---------------------------------------------------------------------------
// Academic Cohorts — /api/v1/academic-cohorts
// ---------------------------------------------------------------------------

export const createAcademicCohortRequestSchema = z.object({
  academicYearId: z.string().guid(),
  academicProgramId: z.string().guid().nullable().optional(),
  academicLevelId: z.string().guid().nullable().optional(),
  parentCohortId: z.string().guid().nullable().optional(),
  name: z.string().min(1).max(255),
  capacity: z.number().int().min(1).nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type CreateAcademicCohortRequest = z.infer<typeof createAcademicCohortRequestSchema>;

export const updateAcademicCohortRequestSchema = z.object({
  academicYearId: z.string().guid().optional(),
  academicProgramId: z.string().guid().nullable().optional(),
  academicLevelId: z.string().guid().nullable().optional(),
  parentCohortId: z.string().guid().nullable().optional(),
  name: z.string().min(1).max(255).optional(),
  capacity: z.number().int().min(1).nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type UpdateAcademicCohortRequest = z.infer<typeof updateAcademicCohortRequestSchema>;

export const academicCohortResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  academicYearId: z.string().guid(),
  academicProgramId: z.string().guid().nullable(),
  academicLevelId: z.string().guid().nullable(),
  parentCohortId: z.string().guid().nullable(),
  name: z.string(),
  capacity: z.number().nullable(),
  status: academicStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type AcademicCohortResponse = z.infer<typeof academicCohortResponseSchema>;

export const academicCohortListResponseSchema = z.object({
  academicCohorts: z.array(academicCohortResponseSchema),
});

// ---------------------------------------------------------------------------
// Subjects — /api/v1/subjects
// ---------------------------------------------------------------------------

export const createSubjectRequestSchema = z.object({
  code: z.string().min(1).max(50).nullable().optional(),
  name: z.string().min(1).max(255),
  description: z.string().nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type CreateSubjectRequest = z.infer<typeof createSubjectRequestSchema>;

export const updateSubjectRequestSchema = z.object({
  code: z.string().min(1).max(50).nullable().optional(),
  name: z.string().min(1).max(255).optional(),
  description: z.string().nullable().optional(),
  status: academicStatusSchema.optional(),
});

export type UpdateSubjectRequest = z.infer<typeof updateSubjectRequestSchema>;

export const subjectResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  code: z.string().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  status: academicStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type SubjectResponse = z.infer<typeof subjectResponseSchema>;

export const subjectListResponseSchema = z.object({
  subjects: z.array(subjectResponseSchema),
});

// ---------------------------------------------------------------------------
// Subject Offerings — /api/v1/subject-offerings
// ---------------------------------------------------------------------------

export const createSubjectOfferingRequestSchema = z.object({
  subjectId: z.string().guid(),
  academicTermId: z.string().guid(),
  academicCohortId: z.string().guid(),
  status: academicStatusSchema.optional(),
});

export type CreateSubjectOfferingRequest = z.infer<typeof createSubjectOfferingRequestSchema>;

export const updateSubjectOfferingRequestSchema = z.object({
  subjectId: z.string().guid().optional(),
  academicTermId: z.string().guid().optional(),
  academicCohortId: z.string().guid().optional(),
  status: academicStatusSchema.optional(),
});

export type UpdateSubjectOfferingRequest = z.infer<typeof updateSubjectOfferingRequestSchema>;

export const subjectOfferingResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  subjectId: z.string().guid(),
  academicTermId: z.string().guid(),
  academicCohortId: z.string().guid(),
  status: academicStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type SubjectOfferingResponse = z.infer<typeof subjectOfferingResponseSchema>;

export const subjectOfferingListResponseSchema = z.object({
  subjectOfferings: z.array(subjectOfferingResponseSchema),
});

// ---------------------------------------------------------------------------
// List query schemas — filtering
// ---------------------------------------------------------------------------

export const listAcademicTermsQuerySchema = z.object({
  academicYearId: z.string().guid().optional(),
});

export const listAcademicLevelsQuerySchema = z.object({
  academicProgramId: z.string().guid().optional(),
});

export const listAcademicCohortsQuerySchema = z.object({
  academicYearId: z.string().guid().optional(),
});

export const listSubjectOfferingsQuerySchema = z.object({
  academicTermId: z.string().guid().optional(),
  academicCohortId: z.string().guid().optional(),
});

// ---------------------------------------------------------------------------
// Academic Year Rollover — /api/v1/academic-years/rollover
// ---------------------------------------------------------------------------

export const rolloverPreviewRequestSchema = z.object({
  sourceAcademicYearId: z.string().guid(),
  destinationAcademicYearId: z.string().guid(),
});

export type RolloverPreviewRequest = z.infer<typeof rolloverPreviewRequestSchema>;

export const rolloverExecuteRequestSchema = z.object({
  sourceAcademicYearId: z.string().guid(),
  destinationAcademicYearId: z.string().guid(),
  previewHash: z.string(),
});

export type RolloverExecuteRequest = z.infer<typeof rolloverExecuteRequestSchema>;

export const cohortProgressionPreviewSchema = z.object({
  sourceCohortId: z.string().guid(),
  sourceCohortName: z.string(),
  sourceLevelName: z.string(),
  sourceLevelSequence: z.number(),
  destinationAction: z.enum(["progress", "graduate"]),
  destinationLevelName: z.string().nullable().optional(),
  destinationLevelSequence: z.number().nullable().optional(),
  destinationLevelId: z.string().guid().nullable().optional(),
  destinationCohortId: z.string().guid().nullable().optional(),
});

export type CohortProgressionPreview = z.infer<typeof cohortProgressionPreviewSchema>;

export const offeringCarryForwardPreviewSchema = z.object({
  sourceOfferingId: z.string().guid(),
  sourceSubjectName: z.string(),
  sourceTermSequence: z.number(),
  sourceCohortName: z.string(),
  action: z.enum(["create", "reuse", "conflict"]),
  destinationTermSequence: z.number(),
  destinationCohortName: z.string().nullable().optional(),
  destinationCohortId: z.string().guid().nullable().optional(),
  subjectId: z.string().guid().nullable().optional(),
  destinationTermId: z.string().guid().nullable().optional(),
  conflictReason: z.string().nullable().optional(),
});

export type OfferingCarryForwardPreview = z.infer<typeof offeringCarryForwardPreviewSchema>;

export const termMappingPreviewSchema = z.object({
  sourceTermId: z.string().guid(),
  sourceTermName: z.string(),
  sourceTermSequence: z.number(),
  destinationTermId: z.string().guid().nullable(),
  destinationTermName: z.string().nullable(),
  destinationTermSequence: z.number(),
  missing: z.boolean(),
});

export type TermMappingPreview = z.infer<typeof termMappingPreviewSchema>;

export const rolloverPreviewResponseSchema = z.object({
  sourceYear: z.object({
    id: z.string().guid(),
    name: z.string(),
    lifecycleStatus: z.enum(["upcoming", "current", "closed"]),
    startDate: z.string(),
    endDate: z.string(),
  }),
  destinationYear: z.object({
    id: z.string().guid(),
    name: z.string(),
    lifecycleStatus: z.enum(["upcoming", "current", "closed"]),
    startDate: z.string(),
    endDate: z.string(),
  }),
  cohortProgressions: z.array(
    z.object({
      sourceCohortId: z.string().guid(),
      sourceCohortName: z.string(),
      sourceLevelName: z.string(),
      sourceLevelSequence: z.number(),
      destinationAction: z.enum(["progress", "graduate"]),
      destinationLevelName: z.string().nullable().optional(),
      destinationLevelSequence: z.number().nullable().optional(),
      destinationCohortId: z.string().guid().nullable().optional(),
    }),
  ),
  offeringCarryForwards: z.array(
    z.object({
      sourceOfferingId: z.string().guid(),
      sourceSubjectName: z.string(),
      sourceTermSequence: z.number(),
      sourceCohortName: z.string(),
      action: z.enum(["create", "reuse", "conflict"]),
      destinationTermSequence: z.number(),
      destinationCohortName: z.string().nullable().optional(),
      conflictReason: z.string().nullable().optional(),
    }),
  ),
  termMappings: z.array(
    z.object({
      sourceTermId: z.string().guid(),
      sourceTermName: z.string(),
      sourceTermSequence: z.number(),
      destinationTermId: z.string().guid().nullable(),
      destinationTermName: z.string().nullable(),
      destinationTermSequence: z.number(),
      missing: z.boolean(),
    }),
  ),
  summary: z.object({
    cohortsToProgress: z.number(),
    cohortsToGraduate: z.number(),
    offeringsToCreate: z.number(),
    offeringsToReuse: z.number(),
  }),
  warnings: z.array(z.string()),
  blockers: z.array(z.string()),
  previewHash: z.string(),
});

export type RolloverPreviewResponse = z.infer<typeof rolloverPreviewResponseSchema>;

export const rolloverExecuteResponseSchema = z.object({
  rolloverId: z.string().guid(),
  status: z.enum(["completed", "failed"]),
  summary: z.object({
    cohortsProgressed: z.number(),
    cohortsGraduated: z.number(),
    offeringsCreated: z.number(),
    offeringsReused: z.number(),
  }),
});

export type RolloverExecuteResponse = z.infer<typeof rolloverExecuteResponseSchema>;

export const rolloverHistoryItemSchema = z.object({
  id: z.string().guid(),
  sourceAcademicYearId: z.string().guid(),
  destinationAcademicYearId: z.string().guid(),
  status: z.enum(["running", "completed", "failed"]),
  initiatedByUserId: z.string().guid(),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  summary: z.object({
    cohortsProgressed: z.number(),
    cohortsGraduated: z.number(),
    offeringsCreated: z.number(),
    offeringsReused: z.number(),
  }),
  error: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export type RolloverHistoryItem = z.infer<typeof rolloverHistoryItemSchema>;

export const rolloverHistoryResponseSchema = z.object({
  history: z.array(rolloverHistoryItemSchema),
});

export type RolloverHistoryResponse = z.infer<typeof rolloverHistoryResponseSchema>;
