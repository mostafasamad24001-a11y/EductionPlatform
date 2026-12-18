import { z } from "zod";
import {
  createAssessmentRequestSchema,
  patchAssessmentRequestSchema,
} from "@education-template/shared";

export interface CreateAssessmentFormValues {
  subjectOfferingId: string;
  title: string;
  instructions: string;
  timeLimitMinutes: string;
  maxAttempts: string;
  shuffleQuestions: boolean;
}

export interface EditAssessmentFormValues {
  title: string;
  instructions: string;
  timeLimitMinutes: string;
  maxAttempts: string;
  shuffleQuestions: boolean;
}

function numberOrNull(raw: string): number | null {
  if (raw.trim() === "") return null;
  return Number(raw);
}

function attempts(raw: string): number {
  return raw.trim() === "" ? 1 : Number(raw);
}

/**
 * Raw layers only add friendly messages; wire constraints (uuid, caps, ranges,
 * strictness) come from the shared schemas the API route parses with.
 */
const createAssessmentFormPayloadSchema = z
  .object({
    subjectOfferingId: z.string().min(1, "Enter a subject offering ID."),
    title: z.string().trim().min(1, "Title is required."),
    instructions: z.string(),
    timeLimitMinutes: z.string(),
    maxAttempts: z.string(),
    shuffleQuestions: z.boolean(),
  })
  .transform((value) => ({
    subjectOfferingId: value.subjectOfferingId,
    title: value.title,
    instructions: value.instructions.trim() || null,
    timeLimitMinutes: numberOrNull(value.timeLimitMinutes),
    maxAttempts: attempts(value.maxAttempts),
    shuffleQuestions: value.shuffleQuestions,
  }));

export const createAssessmentFormSchema =
  createAssessmentFormPayloadSchema.pipe(
    createAssessmentRequestSchema as unknown as z.ZodType<
      z.output<typeof createAssessmentRequestSchema>,
      z.output<typeof createAssessmentFormPayloadSchema>
    >,
  );

const editAssessmentFormPayloadSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required."),
    instructions: z.string(),
    timeLimitMinutes: z.string(),
    maxAttempts: z.string(),
    shuffleQuestions: z.boolean(),
  })
  .transform((value) => ({
    title: value.title,
    instructions: value.instructions.trim() || null,
    timeLimitMinutes: numberOrNull(value.timeLimitMinutes),
    maxAttempts: attempts(value.maxAttempts),
    shuffleQuestions: value.shuffleQuestions,
  }));

export const editAssessmentFormSchema = editAssessmentFormPayloadSchema.pipe(
  patchAssessmentRequestSchema as unknown as z.ZodType<
    z.output<typeof patchAssessmentRequestSchema>,
    z.output<typeof editAssessmentFormPayloadSchema>
  >,
);
