import { z } from "zod";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

export const assessmentQuestionTypeSchema = z.enum([
  "single_choice",
  "multiple_choice",
  "true_false",
]);

export const assessmentChoiceManagerSchema = z
  .object({
    id: uuid,
    sequence: z.number().int().min(1),
    text: z.string().trim().min(1).max(500),
    isCorrect: z.boolean(),
  })
  .strict();

export const assessmentChoiceStudentSchema = z
  .object({
    id: uuid,
    sequence: z.number().int().min(1),
    text: z.string(),
  })
  .strict();

export const assessmentQuestionManagerSchema = z
  .object({
    id: uuid,
    sequence: z.number().int().min(1),
    questionType: assessmentQuestionTypeSchema,
    text: z.string().trim().min(1).max(2000),
    points: z.number().min(0.01).max(1000),
    correctBoolean: z.boolean().nullable(),
    choices: z.array(assessmentChoiceManagerSchema).optional(),
    createdAt: instant,
    updatedAt: instant,
  })
  .strict();

export const assessmentQuestionStudentSchema = z
  .object({
    id: uuid,
    sequence: z.number().int().min(1),
    questionType: assessmentQuestionTypeSchema,
    text: z.string(),
    choices: z.array(assessmentChoiceStudentSchema).optional(),
  })
  .strict();

export const listQuestionsResponseSchema = z
  .object({ questions: z.array(assessmentQuestionManagerSchema) })
  .strict();

export const createQuestionRequestSchema = z
  .object({
    questionType: assessmentQuestionTypeSchema,
    text: z.string().trim().min(1).max(2000),
    points: z.number().min(0.01).max(1000).multipleOf(0.01).default(1).optional(),
    correctBoolean: z.boolean().optional(),
    choices: z
      .array(
        z
          .object({
            text: z.string().trim().min(1).max(500),
            isCorrect: z.boolean(),
          })
          .strict(),
      )
      .min(2)
      .max(10)
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.questionType === "true_false") {
      if (value.choices !== undefined && value.choices.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "true_false questions do not accept choices",
        });
      }
      if (value.correctBoolean === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "correctBoolean is required for true_false questions",
        });
      }
    } else {
      const choices = value.choices ?? [];
      const correctCount = choices.filter((c) => c.isCorrect).length;
      if (value.questionType === "single_choice" && correctCount !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "single_choice must have exactly 1 correct choice",
        });
      }
      if (value.questionType === "multiple_choice" && correctCount < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "multiple_choice must have at least 1 correct choice",
        });
      }
    }
  });

export const patchQuestionRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(2000).optional(),
    points: z.number().min(0.01).max(1000).multipleOf(0.01).optional(),
    correctBoolean: z.boolean().optional(),
    correctChoiceIds: z.array(uuid).max(10).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be provided")
  .superRefine((value, ctx) => {
    if (value.correctBoolean !== undefined && value.correctChoiceIds !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cannot mix correctBoolean with correctChoiceIds",
      });
    }
  });

export const createChoiceRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(500),
  })
  .strict();

export const patchChoiceRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(500),
  })
  .strict();

export const reorderQuestionsRequestSchema = z
  .object({
    questionIds: z.array(uuid).min(1).max(100),
  })
  .strict();

export const reorderQuestionsResponseSchema = z
  .object({ questions: z.array(assessmentQuestionManagerSchema) })
  .strict();

export type AssessmentQuestionType = z.infer<typeof assessmentQuestionTypeSchema>;
export type AssessmentChoiceManager = z.infer<typeof assessmentChoiceManagerSchema>;
export type AssessmentChoiceStudent = z.infer<typeof assessmentChoiceStudentSchema>;
export type AssessmentQuestionManager = z.infer<typeof assessmentQuestionManagerSchema>;
export type AssessmentQuestionStudent = z.infer<typeof assessmentQuestionStudentSchema>;
export type CreateQuestionRequest = z.infer<typeof createQuestionRequestSchema>;
export type PatchQuestionRequest = z.infer<typeof patchQuestionRequestSchema>;
export type CreateChoiceRequest = z.infer<typeof createChoiceRequestSchema>;
export type PatchChoiceRequest = z.infer<typeof patchChoiceRequestSchema>;
export type ReorderQuestionsRequest = z.infer<typeof reorderQuestionsRequestSchema>

// ---------------------------------------------------------------------------
// Question Bank: logical Question identity (institution-scoped)
// ---------------------------------------------------------------------------

export const questionTypeSchema = z.enum(["single_choice", "multiple_choice", "true_false"]);

export const questionBankSchema = z.object({
  id: z.string().guid(),
  institution_id: z.string().guid(),
  question_type: questionTypeSchema,
  created_by_membership_id: z.string().guid().nullable(),
  created_at: instant,
  updated_at: instant,
}).strict();

export type QuestionBank = z.infer<typeof questionBankSchema>;

export const questionVersionSchema = z.object({
  id: z.string().guid(),
  question_id: z.string().guid(),
  version_number: z.number().int().min(1),
  question_type: questionTypeSchema,
  text: z.string().trim().min(1).max(2000),
  points: z.number().min(0.01).max(1000.00).refine((v) => Number.isFinite(v), {
    message: "points must be a finite number between 0.01 and 1000.00",
  }),
  correct_boolean: z.boolean().nullable(),
  created_at: instant,
}).strict();

export type QuestionVersion = z.infer<typeof questionVersionSchema>;

export const createQuestionBankRequestSchema = z.object({
  institution_id: z.string().guid(),
  question_type: questionTypeSchema,
  text: z.string().trim().min(1).max(2000),
  points: z.number().min(0.01).max(1000).multipleOf(0.01).default(1),
  correct_boolean: z.boolean().optional(),
}).strict();

export type CreateQuestionBankRequest = z.infer<typeof createQuestionBankRequestSchema>;;
