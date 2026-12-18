import { z } from "zod";

const instant = z.string().datetime({ offset: true });

/** Summary of submission state — used in list/roster views. */
export const assignmentSubmissionSummarySchema = z.object({
  id: z.string().guid(), submittedAt: instant.nullable(), updatedAt: instant.nullable(),
  isLate: z.boolean().default(false),
}).strict();

/** Full response DTO — includes text content and timestamps. */
export const assignmentSubmissionResponseSchema = z.object({
  id: z.string().guid(), textContent: z.string().nullable(), submittedAt: instant.nullable(),
  createdAt: instant, updatedAt: instant,
  isLate: z.boolean().default(false),
}).strict();

/** Input for creating/updating own submission text (student-facing). */
export const updateOwnAssignmentSubmissionRequestSchema = z.object({
  textContent: z.string().trim().min(1).max(20_000),
}).strict();

/** Response DTO for the update-own-submission endpoint. */
export const updateOwnAssignmentSubmissionResponseSchema = z.object({
  submission: assignmentSubmissionResponseSchema,
}).strict();

export const assignmentSubmissionRosterQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();
export const assignmentSubmissionRosterResponseSchema = z.object({
  assignment: z.object({
    id: z.string().guid(), title: z.string(), status: z.enum(["draft", "published", "archived"]),
    subjectOffering: z.lazy(asyncOffering), dueAt: instant.nullable(),
  }).strict(),
  entries: z.array(z.object({
    offeringEnrollmentId: z.string().guid(),
    student: z.object({ membershipId: z.string().guid(), displayName: z.string().nullable(), avatarUrl: z.string().nullable() }).strict(),
    eligibility: z.enum(["current", "historical"]), submission: assignmentSubmissionResponseSchema.nullable(),
  }).strict()),
  institutionTimezone: z.string(), limit: z.number().int(), offset: z.number().int(), hasMore: z.boolean(),
}).strict();

function asyncOffering() {
  return z.object({
    id: z.string().guid(),
    subject: z.object({ id: z.string().guid(), name: z.string(), code: z.string().nullable() }).strict(),
    cohort: z.object({ id: z.string().guid(), name: z.string() }).strict(),
    term: z.object({ id: z.string().guid(), name: z.string() }).strict(),
    academicYear: z.object({ id: z.string().guid(), name: z.string() }).strict(),
  }).strict();
}

export type AssignmentSubmissionSummary = z.infer<typeof assignmentSubmissionSummarySchema>;
export type AssignmentSubmissionResponse = z.infer<typeof assignmentSubmissionResponseSchema>;
export type UpdateOwnAssignmentSubmissionRequest = z.infer<typeof updateOwnAssignmentSubmissionRequestSchema>;
export type AssignmentSubmissionRosterQuery = z.infer<typeof assignmentSubmissionRosterQuerySchema>;
export type AssignmentSubmissionRosterResponse = z.infer<typeof assignmentSubmissionRosterResponseSchema>;
