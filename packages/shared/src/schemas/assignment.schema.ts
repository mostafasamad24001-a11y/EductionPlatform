import { z } from "zod";
import { assignmentSubmissionResponseSchema, assignmentSubmissionSummarySchema } from "./assignment-submission.schema.js";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });
const nullableInstant = instant.nullable();
const optionalNullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional();

export const assignmentStatusSchema = z.enum(["draft", "published", "archived"]);
export const assignmentAvailabilitySchema = z.enum(["draft", "not_open", "open", "late", "closed", "archived"]);
export const assignmentIdentitySummarySchema = z.object({
  membershipId: uuid, displayName: z.string().nullable(), avatarUrl: z.string().nullable(),
}).strict();
export const assignmentOfferingSummarySchema = z.object({
  id: uuid,
  subject: z.object({ id: uuid, name: z.string(), code: z.string().nullable() }).strict(),
  cohort: z.object({ id: uuid, name: z.string() }).strict(),
  term: z.object({ id: uuid, name: z.string() }).strict(),
  academicYear: z.object({ id: uuid, name: z.string() }).strict(),
}).strict();

const temporalFields = {
  opensAt: nullableInstant, dueAt: nullableInstant, closesAt: nullableInstant,
};
export const studentAssignmentSummarySchema = z.object({
  id: uuid, subjectOffering: assignmentOfferingSummarySchema, title: z.string(),
  status: z.enum(["published", "archived"]), ...temporalFields,
  availability: z.enum(["not_open", "open", "late", "closed", "archived"]),
  canSubmit: z.boolean(), ownSubmission: assignmentSubmissionSummarySchema.nullable(),
  createdAt: instant, updatedAt: instant,
}).strict();
export const studentAssignmentDetailResponseSchema = z.object({
  assignment: studentAssignmentSummarySchema.omit({ ownSubmission: true }).extend({
    instructions: z.string().nullable(),
  }).strict(),
  ownSubmission: assignmentSubmissionResponseSchema.nullable(), institutionTimezone: z.string(),
}).strict();
export const managerAssignmentSummarySchema = z.object({
  id: uuid, subjectOffering: assignmentOfferingSummarySchema, title: z.string(),
  status: assignmentStatusSchema, ...temporalFields, availability: assignmentAvailabilitySchema,
  createdAt: instant, updatedAt: instant,
}).strict();
export const managerAssignmentDetailResponseSchema = z.object({
  assignment: managerAssignmentSummarySchema.extend({
    instructions: z.string().nullable(), createdBy: assignmentIdentitySummarySchema,
    updatedBy: assignmentIdentitySummarySchema,
  }).strict(),
  institutionTimezone: z.string(),
}).strict();

export const createAssignmentRequestSchema = z.object({
  subjectOfferingId: uuid, title: z.string().trim().min(1).max(200),
  instructions: optionalNullableText(20_000), opensAt: nullableInstant.optional(),
  dueAt: nullableInstant.optional(), closesAt: nullableInstant.optional(),
}).strict();
export const patchAssignmentRequestSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(), instructions: optionalNullableText(20_000),
  opensAt: nullableInstant.optional(), dueAt: nullableInstant.optional(), closesAt: nullableInstant.optional(),
  status: z.enum(["published", "archived"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one field must be provided")
  .refine((value) => !value.status || Object.keys(value).length === 1, "Status transition must be the only field");
export const assignmentParamsSchema = z.object({ assignmentId: uuid }).strict();

const pagination = { limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0) };
export const listMyAssignmentsQuerySchema = z.object({
  subjectOfferingId: uuid.optional(), status: z.enum(["published", "archived"]).default("published"), ...pagination,
}).strict();
export const listMyAssignmentsResponseSchema = z.object({
  assignments: z.array(studentAssignmentSummarySchema), institutionTimezone: z.string(),
  limit: z.number().int(), offset: z.number().int(), hasMore: z.boolean(),
}).strict();
export const listAssignmentsQuerySchema = z.object({
  subjectOfferingId: uuid.optional(), status: assignmentStatusSchema.optional(),
  q: z.string().trim().max(100).transform((value) => value || undefined).optional(), ...pagination,
}).strict();
export const listAssignmentsResponseSchema = z.object({
  assignments: z.array(managerAssignmentSummarySchema), institutionTimezone: z.string(),
  limit: z.number().int(), offset: z.number().int(), hasMore: z.boolean(),
}).strict();
export const assignmentOfferingDiscoveryQuerySchema = z.object({
  q: z.string().trim().max(100).transform((value) => value || undefined).optional(), ...pagination,
}).strict();
export const assignmentOfferingDiscoveryResponseSchema = z.object({
  offerings: z.array(assignmentOfferingSummarySchema), institutionTimezone: z.string(),
  limit: z.number().int(), offset: z.number().int(), hasMore: z.boolean(),
}).strict();

export type AssignmentStatus = z.infer<typeof assignmentStatusSchema>;
export type AssignmentAvailability = z.infer<typeof assignmentAvailabilitySchema>;
export type AssignmentIdentitySummary = z.infer<typeof assignmentIdentitySummarySchema>;
export type AssignmentOfferingSummary = z.infer<typeof assignmentOfferingSummarySchema>;
export type StudentAssignmentSummary = z.infer<typeof studentAssignmentSummarySchema>;
export type StudentAssignmentDetailResponse = z.infer<typeof studentAssignmentDetailResponseSchema>;
export type ManagerAssignmentSummary = z.infer<typeof managerAssignmentSummarySchema>;
export type ManagerAssignmentDetailResponse = z.infer<typeof managerAssignmentDetailResponseSchema>;
export type CreateAssignmentRequest = z.infer<typeof createAssignmentRequestSchema>;
export type PatchAssignmentRequest = z.infer<typeof patchAssignmentRequestSchema>;
export type ListMyAssignmentsQuery = z.infer<typeof listMyAssignmentsQuerySchema>;
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
export type AssignmentOfferingDiscoveryQuery = z.infer<typeof assignmentOfferingDiscoveryQuerySchema>;
