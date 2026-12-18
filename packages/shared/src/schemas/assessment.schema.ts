import { z } from "zod";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });
const nullableInstant = instant.nullable();
const optionalNullableText = (max: number) => z
  .string()
  .trim()
  .max(max)
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

export const assessmentStatusSchema = z.enum(["draft", "published", "archived"]);
export const managerAssessmentAvailabilitySchema = z.enum([
  "draft",
  "not_open",
  "open",
  "closed",
  "archived",
]);
export const studentAssessmentAvailabilitySchema = z.enum([
  "not_open",
  "open",
  "closed",
  "archived",
]);
export const assessmentAttemptStatusSchema = z.enum(["in_progress", "submitted"]);

export const assessmentIdentitySummarySchema = z
  .object({
    membershipId: uuid,
    displayName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  })
  .strict();

export const assessmentOfferingSummarySchema = z
  .object({
    id: uuid,
    subject: z.object({ id: uuid, name: z.string(), code: z.string().nullable() }).strict(),
    cohort: z.object({ id: uuid, name: z.string() }).strict(),
    term: z.object({ id: uuid, name: z.string() }).strict(),
    academicYear: z.object({ id: uuid, name: z.string() }).strict(),
  })
  .strict();

const temporalFields = {
  opensAt: nullableInstant,
  dueAt: nullableInstant,
  closesAt: nullableInstant,
};

export const studentAssessmentSummarySchema = z
  .object({
    id: uuid,
    subjectOffering: assessmentOfferingSummarySchema,
    title: z.string(),
    status: z.enum(["published", "archived"]),
    availability: studentAssessmentAvailabilitySchema,
    ...temporalFields,
    timeLimitMinutes: z.number().int().min(1).max(480).nullable(),
    maxAttempts: z.number().int().min(1).max(10),
    attemptsUsed: z.number().int().min(0),
    attemptsRemaining: z.number().int().min(0),
    canStart: z.boolean(),
    hasInProgressAttempt: z.boolean(),
    createdAt: instant,
    updatedAt: instant,
  })
  .strict();

export const studentSubmittedAttemptSummarySchema = z
  .object({
    id: uuid,
    attemptNumber: z.number().int().min(1),
    status: z.literal("submitted"),
    startedAt: instant,
    expiresAt: nullableInstant,
    submittedAt: instant,
    score: z.number().min(0),
    maxScore: z.number().positive(),
    percentage: z.number().min(0).max(100),
  })
  .strict();

export const studentInProgressAttemptSummarySchema = z
  .object({
    id: uuid,
    attemptNumber: z.number().int().min(1),
    status: z.literal("in_progress"),
    startedAt: instant,
    expiresAt: nullableInstant,
    submittedAt: z.null(),
    score: z.null(),
    maxScore: z.null(),
  })
  .strict();

export const studentAttemptSummarySchema = z.union([
  studentInProgressAttemptSummarySchema,
  studentSubmittedAttemptSummarySchema,
]);

export const studentAssessmentDetailResponseSchema = z
  .object({
    assessment: z
      .object({
        id: uuid,
        subjectOffering: assessmentOfferingSummarySchema,
        title: z.string(),
        instructions: z.string().nullable(),
        status: z.enum(["published", "archived"]),
        availability: studentAssessmentAvailabilitySchema,
        ...temporalFields,
        timeLimitMinutes: z.number().int().min(1).max(480).nullable(),
        maxAttempts: z.number().int().min(1).max(10),
        attemptsUsed: z.number().int().min(0),
        attemptsRemaining: z.number().int().min(0),
        canStart: z.boolean(),
        ownInProgressAttemptId: uuid.nullable(),
        createdAt: instant,
        updatedAt: instant,
      })
      .strict(),
    ownSubmittedAttempts: z.array(studentSubmittedAttemptSummarySchema).max(10),
    institutionTimezone: z.string(),
  })
  .strict();

export const managerAssessmentSummarySchema = z
  .object({
    id: uuid,
    subjectOffering: assessmentOfferingSummarySchema,
    title: z.string(),
    status: assessmentStatusSchema,
    availability: managerAssessmentAvailabilitySchema,
    ...temporalFields,
    timeLimitMinutes: z.number().int().min(1).max(480).nullable(),
    maxAttempts: z.number().int().min(1).max(10),
    shuffleQuestions: z.boolean(),
    attemptCount: z.number().int().min(0),
    createdAt: instant,
    updatedAt: instant,
  })
  .strict();

export const managerAssessmentDetailResponseSchema = z
  .object({
    assessment: managerAssessmentSummarySchema
      .extend({
        instructions: z.string().nullable(),
        createdBy: assessmentIdentitySummarySchema,
        updatedBy: assessmentIdentitySummarySchema,
      })
      .strict(),
    institutionTimezone: z.string(),
  })
  .strict();

export const createAssessmentRequestSchema = z
  .object({
    subjectOfferingId: uuid,
    title: z.string().trim().min(1).max(200),
    instructions: optionalNullableText(20_000),
    opensAt: nullableInstant.optional(),
    dueAt: nullableInstant.optional(),
    closesAt: nullableInstant.optional(),
    timeLimitMinutes: z.number().int().min(1).max(480).nullable().optional(),
    maxAttempts: z.number().int().min(1).max(10).default(1).optional(),
    shuffleQuestions: z.boolean().default(false).optional(),
  })
  .strict();

export const patchAssessmentRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    instructions: optionalNullableText(20_000),
    opensAt: nullableInstant.optional(),
    dueAt: nullableInstant.optional(),
    closesAt: nullableInstant.optional(),
    timeLimitMinutes: z.number().int().min(1).max(480).nullable().optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
    shuffleQuestions: z.boolean().optional(),
    status: z.enum(["published", "archived"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be provided")
  .refine(
    (value) => !value.status || Object.keys(value).length === 1,
    "Status transition must be the only field",
  );

export const assessmentParamsSchema = z.object({ assessmentId: uuid }).strict();
export const questionParamsSchema = z.object({ assessmentId: uuid, questionId: uuid }).strict();
export const choiceParamsSchema = z
  .object({ assessmentId: uuid, questionId: uuid, choiceId: uuid })
  .strict();

const pagination20 = {
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};
const pagination50 = {
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
};

export const listStudentAssessmentsQuerySchema = z
  .object({
    subjectOfferingId: uuid.optional(),
    status: z.enum(["published", "archived"]).default("published"),
    ...pagination20,
  })
  .strict();

export const listStudentAssessmentsResponseSchema = z
  .object({
    assessments: z.array(studentAssessmentSummarySchema),
    institutionTimezone: z.string(),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export const listManagerAssessmentsQuerySchema = z
  .object({
    subjectOfferingId: uuid.optional(),
    status: assessmentStatusSchema.optional(),
    q: z
      .string()
      .trim()
      .max(200)
      .transform((value) => (value ? value : undefined))
      .optional(),
    ...pagination20,
  })
  .strict();

export const listManagerAssessmentsResponseSchema = z
  .object({
    assessments: z.array(managerAssessmentSummarySchema),
    institutionTimezone: z.string(),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export const assessmentOfferingDiscoveryQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .max(100)
      .transform((value) => (value ? value : undefined))
      .optional(),
    ...pagination50,
  })
  .strict();

export const assessmentOfferingDiscoveryResponseSchema = z
  .object({
    offerings: z.array(assessmentOfferingSummarySchema),
    institutionTimezone: z.string(),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export type AssessmentStatus = z.infer<typeof assessmentStatusSchema>;
export type ManagerAssessmentAvailability = z.infer<typeof managerAssessmentAvailabilitySchema>;
export type StudentAssessmentAvailability = z.infer<typeof studentAssessmentAvailabilitySchema>;
export type AssessmentAttemptStatus = z.infer<typeof assessmentAttemptStatusSchema>;
export type AssessmentIdentitySummary = z.infer<typeof assessmentIdentitySummarySchema>;
export type AssessmentOfferingSummary = z.infer<typeof assessmentOfferingSummarySchema>;
export type StudentAssessmentSummary = z.infer<typeof studentAssessmentSummarySchema>;
export type StudentAssessmentDetailResponse = z.infer<typeof studentAssessmentDetailResponseSchema>;
export type ManagerAssessmentSummary = z.infer<typeof managerAssessmentSummarySchema>;
export type ManagerAssessmentDetailResponse = z.infer<typeof managerAssessmentDetailResponseSchema>;
export type CreateAssessmentRequest = z.infer<typeof createAssessmentRequestSchema>;
export type PatchAssessmentRequest = z.infer<typeof patchAssessmentRequestSchema>;
export type ListStudentAssessmentsQuery = z.infer<typeof listStudentAssessmentsQuerySchema>;
export type ListManagerAssessmentsQuery = z.infer<typeof listManagerAssessmentsQuerySchema>;
export type AssessmentOfferingDiscoveryQuery = z.infer<typeof assessmentOfferingDiscoveryQuerySchema>;
export type StudentInProgressAttemptSummary = z.infer<typeof studentInProgressAttemptSummarySchema>;
export type StudentSubmittedAttemptSummary = z.infer<typeof studentSubmittedAttemptSummarySchema>;
export type StudentAttemptSummary = z.infer<typeof studentAttemptSummarySchema>;
