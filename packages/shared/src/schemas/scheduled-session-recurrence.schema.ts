import { z } from "zod";
import { roomSummarySchema } from "./room.schema.js";
import { sessionTypeSummarySchema } from "./session-type.schema.js";
import { recurrenceOccurrenceHistoryItemSchema } from "./recurrence-exception.schema.js";

const civilDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const nullableText = (max: number) => z.string().max(max).trim().nullable().optional();

export const recurrenceFrequencySchema = z.literal("weekly");
export const isoWeekdaySchema = z.number().int().min(1).max(7);
export const recurrenceTerminationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("endsOn"), endsOn: civilDate }).strict(),
  z.object({ type: z.literal("occurrenceCount"), occurrenceCount: z.number().int().min(1).max(64) }).strict(),
]);

export const recurrenceDefinitionSchema = z.object({
  subjectOfferingId: z.string().guid(),
  frequency: recurrenceFrequencySchema.default("weekly"),
  intervalWeeks: z.number().int().min(1).max(4),
  weekdays: z.array(isoWeekdaySchema).min(1).max(7),
  startsOn: civilDate,
  termination: recurrenceTerminationSchema,
  startTime: clockTime,
  endTime: clockTime,
  teacherMembershipIds: z.array(z.string().guid()).max(10).optional(),
  roomId: z.string().guid().nullable().optional(),
  sessionTypeId: z.string().guid().nullable().optional(),
  location: nullableText(255),
  notes: nullableText(2000),
}).strict();

export const previewRecurrenceRequestSchema = recurrenceDefinitionSchema;
export const createRecurrenceRequestSchema = recurrenceDefinitionSchema.extend({
  idempotencyKey: z.string().uuid(),
}).strict();

export const recurrenceConflictSchema = z.enum(["duplicate", "cohort", "teacher", "room"]);
export const recurrencePreviewOccurrenceSchema = z.object({
  date: civilDate,
  conflicts: z.array(recurrenceConflictSchema).max(4),
});
export const recurrencePreviewResponseSchema = z.object({
  occurrenceCount: z.number().int().min(1).max(64),
  canGenerate: z.boolean(),
  occurrences: z.array(recurrencePreviewOccurrenceSchema).min(1).max(64),
}).superRefine((value, ctx) => {
  if (value.occurrences.length !== value.occurrenceCount) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "occurrences length must equal occurrenceCount" });
  }
  if (value.canGenerate !== value.occurrences.every((item) => item.conflicts.length === 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "canGenerate does not match occurrence conflicts" });
  }
});

const subject = z.object({ id: z.string().guid(), code: z.string().nullable(), name: z.string() });
const named = z.object({ id: z.string().guid(), name: z.string() });
export const recurrenceTeacherSummarySchema = z.object({
  membershipId: z.string().guid(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export const recurrenceRuleSummarySchema = z.object({
  id: z.string().guid(),
  subjectOfferingId: z.string().guid(),
  subject,
  cohort: named,
  term: named,
  academicYear: named,
  frequency: recurrenceFrequencySchema,
  intervalWeeks: z.number().int().min(1).max(4),
  weekdays: z.array(isoWeekdaySchema).min(1).max(7),
  startsOn: civilDate,
  termination: recurrenceTerminationSchema,
  startTime: clockTime,
  endTime: clockTime,
  roomId: z.string().guid().nullable(),
  room: roomSummarySchema.nullable(),
  sessionTypeId: z.string().guid().nullable(),
  sessionType: sessionTypeSummarySchema.nullable(),
  location: z.string().nullable(),
  notes: z.string().nullable(),
  generatedOccurrenceCount: z.number().int().min(1).max(64),
  createdAt: z.string().datetime(),
  generatedAt: z.string().datetime(),
});
export const recurrenceRuleDetailSchema = recurrenceRuleSummarySchema.extend({
  teachers: z.array(recurrenceTeacherSummarySchema).max(10),
  occurrences: z.array(recurrenceOccurrenceHistoryItemSchema).max(64),
});

export const listRecurrenceRulesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();
export const recurrenceRuleIdParamsSchema = z.object({ id: z.string().guid() }).strict();
export const recurrenceRuleListResponseSchema = z.object({
  recurrenceRules: z.array(recurrenceRuleSummarySchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
});
export const createRecurrenceResponseSchema = z.object({
  recurrenceRule: recurrenceRuleDetailSchema,
  scheduledSessionIds: z.array(z.string().guid()).max(64),
  generatedOccurrenceCount: z.number().int().min(1).max(64),
  idempotentReplay: z.boolean(),
});

export type RecurrenceDefinition = z.infer<typeof recurrenceDefinitionSchema>;
export type CreateRecurrenceRequest = z.infer<typeof createRecurrenceRequestSchema>;
export type RecurrencePreviewResponse = z.infer<typeof recurrencePreviewResponseSchema>;
export type RecurrenceRuleSummary = z.infer<typeof recurrenceRuleSummarySchema>;
export type RecurrenceRuleDetail = z.infer<typeof recurrenceRuleDetailSchema>;
export type CreateRecurrenceResponse = z.infer<typeof createRecurrenceResponseSchema>;
