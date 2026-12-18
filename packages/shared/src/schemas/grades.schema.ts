import { z } from "zod";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

export const gradeItemStatusSchema = z.enum(["draft", "released", "archived"]);
export type GradeItemStatus = z.infer<typeof gradeItemStatusSchema>;

export const gradeSourceTypeSchema = z.enum(["manual", "assessment"]);
export type GradeSourceType = z.infer<typeof gradeSourceTypeSchema>;

export const gradeEnrollmentStatusSchema = z.enum(["active", "completed", "withdrawn"]);
export type GradeEnrollmentStatus = z.infer<typeof gradeEnrollmentStatusSchema>;

export const gradeOfferingStatusSchema = z.enum(["active", "archived"]);
export type GradeOfferingStatus = z.infer<typeof gradeOfferingStatusSchema>;

export const gradeHistoryActionSchema = z.enum(["created", "updated", "cleared"]);
export type GradeHistoryAction = z.infer<typeof gradeHistoryActionSchema>;

export const gradeChangeOriginSchema = z.enum(["manual", "assessment_sync"]);
export type GradeChangeOrigin = z.infer<typeof gradeChangeOriginSchema>;

const gradePointsSchema = z.number().refine((v) => Number.isFinite(v) && v >= 0 && v <= 99999999.99, {
  message: "points must be a finite number between 0.00 and 99999999.99",
});
const gradeMaxPointsSchema = z.number().refine(
  (v) => Number.isFinite(v) && v > 0 && v <= 99999999.99,
  { message: "maxPoints must be a finite number between 0.01 and 99999999.99" },
);
const gradePercentageSchema = z.number().refine(
  (v) => Number.isFinite(v) && v >= 0 && v <= 100,
  { message: "percentage must be between 0 and 100" },
);

export const gradeOverallSchema = z
  .object({
    earnedPoints: gradePointsSchema,
    maxPoints: z.number().refine((v) => Number.isFinite(v) && v > 0 && v <= 99999999.99),
    percentage: gradePercentageSchema,
  })
  .strict()
  .nullable();
export type GradeOverall = z.infer<typeof gradeOverallSchema>;

/** Entry feedback — shared by single-save, bulk-save and roster entries. */
export const feedbackSchema = z
  .string()
  .trim()
  .max(10_000)
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();
export type Feedback = z.infer<typeof feedbackSchema>;

/** Manager grade entry (sparse, never an entry map). */
export const managerGradeEntrySchema = z
  .object({
    gradeEntryId: uuid,
    gradeItemId: uuid,
    offeringEnrollmentId: uuid,
    points: gradePointsSchema.nullable(),
    sourceAttemptId: uuid.nullable(),
    feedback: feedbackSchema,
    updatedAt: instant,
  })
  .strict();
export type ManagerGradeEntry = z.infer<typeof managerGradeEntrySchema>;

export const gradeSyncItemSchema = z
  .object({
    offeringEnrollmentId: uuid,
    gradeEntryId: uuid,
    sourceAttemptId: uuid,
    points: gradePointsSchema,
  })
  .strict();
export type GradeSyncItem = z.infer<typeof gradeSyncItemSchema>;

export const gradeSyncResultSchema = z
  .object({
    created: z.array(gradeSyncItemSchema),
    updated: z.array(gradeSyncItemSchema),
    unchanged: z.array(gradeSyncItemSchema),
  })
  .strict();
export type GradeSyncResult = z.infer<typeof gradeSyncResultSchema>;

export const bulkGradeSaveResultSchema = z
  .object({
    created: z.array(uuid),
    updated: z.array(uuid),
    cleared: z.array(uuid),
    unchanged: z.array(uuid),
  })
  .strict();
export type BulkGradeSaveResult = z.infer<typeof bulkGradeSaveResultSchema>;

export const singleGradeSaveClassificationSchema = z.enum(["created", "updated", "cleared", "unchanged"]);
export type SingleGradeSaveClassification = z.infer<typeof singleGradeSaveClassificationSchema>;

export const singleGradeSaveResultSchema = z
  .object({
    classification: singleGradeSaveClassificationSchema,
    entry: managerGradeEntrySchema.nullable(),
  })
  .strict();
export type SingleGradeSaveResult = z.infer<typeof singleGradeSaveResultSchema>;

/* ------------------------------ Manager grade item ------------------------------ */

export const managerGradeItemSchema = z
  .object({
    gradeItemId: uuid,
    name: z.string().min(1).max(200),
    sourceType: gradeSourceTypeSchema,
    status: gradeItemStatusSchema,
    maxPoints: gradeMaxPointsSchema,
    sourceAssessment: z
      .object({ id: uuid, title: z.string() })
      .strict()
      .nullable(),
    createdAt: instant,
    updatedAt: instant,
  })
  .strict();
export type ManagerGradeItem = z.infer<typeof managerGradeItemSchema>;

export const createGradeItemRequestSchema = z.discriminatedUnion("sourceType", [
  z
    .object({
      name: z.string().min(1).max(200),
      sourceType: z.literal("manual"),
      maxPoints: gradeMaxPointsSchema,
    })
    .strict(),
  z
    .object({
      name: z.string().min(1).max(200),
      sourceType: z.literal("assessment"),
      sourceAssessmentId: uuid,
    })
    .strict(),
]);
export type CreateGradeItemRequest = z.infer<typeof createGradeItemRequestSchema>;

export const patchGradeItemRequestSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    status: gradeItemStatusSchema.optional(),
  })
  .strict();
export type PatchGradeItemRequest = z.infer<typeof patchGradeItemRequestSchema>;

export const gradeSyncRequestSchema = z.object({}).strict();
export type GradeSyncRequest = z.infer<typeof gradeSyncRequestSchema>;

/* ------------------------------ Entries ------------------------------ */

export const saveSingleGradeRequestSchema = z
  .object({
    points: gradePointsSchema.nullable(),
    feedback: feedbackSchema,
  })
  .strict();
export type SaveSingleGradeRequest = z.infer<typeof saveSingleGradeRequestSchema>;

export const bulkGradeEntrySchema = z
  .object({
    offeringEnrollmentId: uuid,
    points: gradePointsSchema.nullable(),
  })
  .strict();
export type BulkGradeEntry = z.infer<typeof bulkGradeEntrySchema>;

export const bulkSaveGradeRequestSchema = z
  .object({
    entries: z.array(bulkGradeEntrySchema).min(1).max(100),
  })
  .strict();
export type BulkSaveGradeRequest = z.infer<typeof bulkSaveGradeRequestSchema>;

// Prompt 6: bulk save also supports feedback
export const bulkSaveGradeRequestWithFeedbackSchema = z
  .object({
    entries: z.array(
      z.object({
        offeringEnrollmentId: uuid,
        points: gradePointsSchema.nullable(),
        feedback: feedbackSchema,
      })
    ).min(1).max(100),
  })
  .strict();
export type BulkSaveGradeRequestWithFeedback = z.infer<typeof bulkSaveGradeRequestWithFeedbackSchema>;

/* ------------------------------ Gradebook ------------------------------ */

export const gradeRosterRowSchema = z
  .object({
    offeringEnrollmentId: uuid,
    institutionMembershipId: uuid,
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
    enrollmentStatus: gradeEnrollmentStatusSchema,
    overall: gradeOverallSchema,
    entries: z.array(managerGradeEntrySchema),
  })
  .strict();
export type GradeRosterRow = z.infer<typeof gradeRosterRowSchema>;

export const managerGradebookDetailSchema = z
  .object({
    subjectOfferingId: uuid,
    subjectName: z.string(),
    termName: z.string(),
    offeringStatus: gradeOfferingStatusSchema,
    items: z.array(managerGradeItemSchema),
    roster: z
      .object({
        rows: z.array(gradeRosterRowSchema),
        limit: z.number().int().min(1).max(50),
        offset: z.number().int().min(0),
        hasMore: z.boolean(),
      })
      .strict(),
  })
  .strict();
export type ManagerGradebookDetail = z.infer<typeof managerGradebookDetailSchema>;

export const managerGradeOfferingSummarySchema = z
  .object({
    subjectOfferingId: uuid,
    subjectName: z.string(),
    termName: z.string(),
    offeringStatus: gradeOfferingStatusSchema,
  })
  .strict();
export type ManagerGradeOfferingSummary = z.infer<typeof managerGradeOfferingSummarySchema>;

/* ------------------------------ Student ------------------------------ */

export const studentGradeItemSchema = z
  .object({
    gradeItemId: uuid,
    name: z.string(),
    status: z.enum(["released", "archived"]),
    sourceType: gradeSourceTypeSchema,
    maxPoints: gradeMaxPointsSchema,
    points: gradePointsSchema.nullable(),
    percentage: gradePercentageSchema.nullable(),
    feedback: feedbackSchema,
  })
  .strict();
export type StudentGradeItem = z.infer<typeof studentGradeItemSchema>;

export const studentGradesOfferingSummarySchema = z
  .object({
    subjectOfferingId: uuid,
    subjectName: z.string(),
    enrollmentStatus: gradeEnrollmentStatusSchema,
    academicYear: z.object({ id: uuid, name: z.string() }).strict(),
    term: z.object({ id: uuid, name: z.string() }).strict(),
    overall: gradeOverallSchema,
  })
  .strict();
export type StudentGradesOfferingSummary = z.infer<typeof studentGradesOfferingSummarySchema>;

export const studentGradesListResponseSchema = z
  .object({
    offerings: z.array(studentGradesOfferingSummarySchema),
    limit: z.number().int().min(1).max(50),
    offset: z.number().int().min(0),
    hasMore: z.boolean(),
  })
  .strict();
export type StudentGradesListResponse = z.infer<typeof studentGradesListResponseSchema>;

export const studentGradebookDetailSchema = z
  .object({
    subjectOfferingId: uuid,
    subjectName: z.string(),
    enrollmentStatus: gradeEnrollmentStatusSchema,
    overall: gradeOverallSchema,
    items: z.array(studentGradeItemSchema),
  })
  .strict();
export type StudentGradebookDetail = z.infer<typeof studentGradebookDetailSchema>;

/* ------------------------------ History ------------------------------ */

export const gradeHistoryActorSchema = z
  .object({
    institutionMembershipId: uuid,
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
  })
  .strict();
export type GradeHistoryActor = z.infer<typeof gradeHistoryActorSchema>;

export const gradeHistoryRowSchema = z
  .object({
    id: uuid,
    gradeEntryId: uuid,
    action: gradeHistoryActionSchema,
    changeOrigin: gradeChangeOriginSchema,
    pointsBefore: gradePointsSchema.nullable(),
    pointsAfter: gradePointsSchema.nullable(),
    sourceAttemptIdBefore: uuid.nullable(),
    sourceAttemptIdAfter: uuid.nullable(),
    actor: gradeHistoryActorSchema,
    occurredAt: instant,
  })
  .strict();
export type GradeHistoryRow = z.infer<typeof gradeHistoryRowSchema>;

export const gradeHistoryResponseSchema = z
  .object({
    history: z.array(gradeHistoryRowSchema),
    limit: z.number().int().min(1).max(50),
    offset: z.number().int().min(0),
    hasMore: z.boolean(),
  })
  .strict();
export type GradeHistoryResponse = z.infer<typeof gradeHistoryResponseSchema>;

/* ------------------------------ Queries / params ------------------------------ */

export const listStudentGradesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
export type ListStudentGradesQuery = z.infer<typeof listStudentGradesQuerySchema>;

export const listManagerGradesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
export type ListManagerGradesQuery = z.infer<typeof listManagerGradesQuerySchema>;

export const listManagerRosterQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
export type ListManagerRosterQuery = z.infer<typeof listManagerRosterQuerySchema>;

export const listGradeHistoryQuerySchema = z
  .object({
    offeringEnrollmentId: uuid.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
export type ListGradeHistoryQuery = z.infer<typeof listGradeHistoryQuerySchema>;

export const subjectOfferingParamsSchema = z
  .object({
    subjectOfferingId: uuid,
  })
  .strict();
export type SubjectOfferingParams = z.infer<typeof subjectOfferingParamsSchema>;

export const gradeItemParamsSchema = z
  .object({
    gradeItemId: uuid,
  })
  .strict();
export type GradeItemParams = z.infer<typeof gradeItemParamsSchema>;

export const gradeEntryParamsSchema = z
  .object({
    gradeItemId: uuid,
    offeringEnrollmentId: uuid,
  })
  .strict();
export type GradeEntryParams = z.infer<typeof gradeEntryParamsSchema>;