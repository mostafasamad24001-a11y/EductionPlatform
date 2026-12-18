import { z } from "zod";
import {
  assessmentQuestionStudentSchema,
} from "./assessment-question.schema.js";
import {
  studentInProgressAttemptSummarySchema,
  studentSubmittedAttemptSummarySchema,
} from "./assessment.schema.js";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });
const nullableInstant = instant.nullable();

export const attemptParamsSchema = z.object({ assessmentId: uuid, attemptId: uuid }).strict();
export const attemptIdOnlyParamsSchema = z.object({ attemptId: uuid }).strict();
export const assessmentIdForAttemptParamsSchema = z
  .object({ assessmentId: uuid })
  .strict();

export const studentAttemptAnswerSchema = z
  .object({
    questionId: uuid,
    selectedChoiceIds: z.array(uuid).nullable().optional(),
    booleanAnswer: z.boolean().nullable().optional(),
  })
  .strict();

export const saveAnswersRequestSchema = z
  .object({
    answers: z.array(studentAttemptAnswerSchema).min(1).max(100),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const answer of value.answers) {
      if (seen.has(answer.questionId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Duplicate questionId in request",
          path: ["answers"],
        });
      }
      seen.add(answer.questionId);
      if (answer.selectedChoiceIds !== undefined && answer.selectedChoiceIds !== null) {
        const dups = new Set<string>();
        for (const id of answer.selectedChoiceIds) {
          if (dups.has(id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Duplicate selectedChoiceId in answer",
              path: ["answers"],
            });
          }
          dups.add(id);
        }
      }
    }
  });

export const saveAnswersResponseSchema = z
  .object({
    savedQuestionIds: z.array(uuid),
    clearedQuestionIds: z.array(uuid),
    unchangedQuestionIds: z.array(uuid),
  })
  .strict();

export const studentInProgressAttemptResponseSchema = z
  .object({
    attempt: studentInProgressAttemptSummarySchema
      .extend({
        timeRemainingSeconds: z.number().int().min(0).nullable(),
      })
      .strict(),
    questions: z.array(assessmentQuestionStudentSchema).max(100),
    currentAnswers: z.array(studentAttemptAnswerSchema).max(100),
  })
  .strict();

export const studentSubmittedAttemptResultSchema = z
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

export const startAttemptResponseSchema = studentInProgressAttemptResponseSchema;

export const getAttemptResponseSchema = z.union([
  studentInProgressAttemptResponseSchema,
  studentSubmittedAttemptResultSchema,
]);

export const finalSubmitResponseSchema = studentSubmittedAttemptResultSchema;

export const studentAttemptHistoryResponseSchema = z
  .object({
    assessmentId: uuid,
    attempts: z
      .array(
        z.union([studentInProgressAttemptSummarySchema, studentSubmittedAttemptSummarySchema]),
      )
      .max(10),
  })
  .strict();

const paginationRoster = {
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

export const listManagerAttemptRosterQuerySchema = z
  .object({ ...paginationRoster })
  .strict();

export const managerAttemptRosterEntrySchema = z
  .object({
    studentIdentity: z
      .object({
        membershipId: uuid,
        displayName: z.string().nullable(),
        avatarUrl: z.string().nullable(),
      })
      .strict(),
    attempt: z.union([studentInProgressAttemptSummarySchema, studentSubmittedAttemptSummarySchema]),
  })
  .strict();

export const managerAttemptRosterResponseSchema = z
  .object({
    entries: z.array(managerAttemptRosterEntrySchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export const managerAttemptDetailResponseSchema = z
  .object({
    studentIdentity: z
      .object({
        membershipId: uuid,
        displayName: z.string().nullable(),
        avatarUrl: z.string().nullable(),
      })
      .strict(),
    attempt: z
      .object({
        id: uuid,
        attemptNumber: z.number().int().min(1),
        status: z.enum(["in_progress", "submitted"]),
        startedAt: instant,
        expiresAt: nullableInstant,
        submittedAt: nullableInstant,
        score: z.number().min(0).nullable(),
        maxScore: z.number().positive().nullable(),
        percentage: z.number().min(0).max(100).nullable(),
      })
      .strict(),
    questions: z
      .array(
        z
          .object({
            question: assessmentQuestionStudentSchema,
            points: z.number().min(0.01).max(1000),
            correctAnswer: z
              .object({
                type: z.enum(["single_choice", "multiple_choice", "true_false"]),
                correctChoiceIds: z.array(uuid).optional(),
                correctBoolean: z.boolean().optional(),
              })
              .strict(),
            studentAnswer: studentAttemptAnswerSchema.nullable(),
            earnedPoints: z.number().min(0).nullable(),
            isCorrect: z.boolean().nullable(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();

export type AttemptParams = z.infer<typeof attemptParamsSchema>;
export type AttemptIdOnlyParams = z.infer<typeof attemptIdOnlyParamsSchema>;
export type SaveAnswersRequest = z.infer<typeof saveAnswersRequestSchema>;
export type SaveAnswersResponse = z.infer<typeof saveAnswersResponseSchema>;
export type StudentAttemptAnswer = z.infer<typeof studentAttemptAnswerSchema>;
export type StudentInProgressAttemptResponse = z.infer<typeof studentInProgressAttemptResponseSchema>;
export type StudentSubmittedAttemptResult = z.infer<typeof studentSubmittedAttemptResultSchema>;
export type StartAttemptResponse = z.infer<typeof startAttemptResponseSchema>;
export type GetAttemptResponse = z.infer<typeof getAttemptResponseSchema>;
export type FinalSubmitResponse = z.infer<typeof finalSubmitResponseSchema>;
export type StudentAttemptHistoryResponse = z.infer<typeof studentAttemptHistoryResponseSchema>;
export type ListManagerAttemptRosterQuery = z.infer<typeof listManagerAttemptRosterQuerySchema>;
export type ManagerAttemptRosterEntry = z.infer<typeof managerAttemptRosterEntrySchema>;
export type ManagerAttemptRosterResponse = z.infer<typeof managerAttemptRosterResponseSchema>;
export type ManagerAttemptDetailResponse = z.infer<typeof managerAttemptDetailResponseSchema>;

