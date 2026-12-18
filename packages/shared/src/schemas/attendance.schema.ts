import { z } from "zod";
import { sessionTypeSummarySchema } from "./session-type.schema.js";

const civilDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day || month > 12) return false;
  return day <= new Date(year, month, 0).getDate();
}, "Date must be a valid calendar date");

const identitySchema = z.object({
  membershipId: z.string().guid(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
}).strict();

const subjectSchema = z.object({
  id: z.string().guid(), name: z.string(), code: z.string().nullable(),
}).strict();

export const attendanceStatusSchema = z.enum(["present", "absent", "late", "excused"]);
export const attendanceSessionParamsSchema = z.object({ sessionId: z.string().guid() }).strict();

export const listAttendanceRosterQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

export const attendanceRosterResponseSchema = z.object({
  session: z.object({
    id: z.string().guid(), date: civilDateSchema, startTime: z.string(), endTime: z.string(),
    status: z.enum(["scheduled", "cancelled"]), subject: subjectSchema,
    cohort: z.object({ id: z.string().guid(), name: z.string() }).strict(),
    sessionType: sessionTypeSummarySchema.nullable(),
  }).strict(),
  entries: z.array(z.object({
    offeringEnrollmentId: z.string().guid(), student: identitySchema,
    eligibility: z.enum(["current", "historical"]), status: attendanceStatusSchema.nullable(),
    recordedBy: identitySchema.nullable(), createdAt: z.string().datetime().nullable(),
    updatedAt: z.string().datetime().nullable(),
  }).strict()),
  limit: z.number().int(), offset: z.number().int(), hasMore: z.boolean(), canWrite: z.boolean(),
}).strict();

export const updateAttendanceRequestSchema = z.object({
  entries: z.array(z.object({
    offeringEnrollmentId: z.string().guid(), status: attendanceStatusSchema.nullable(),
  }).strict()).min(1).max(100),
}).strict().superRefine((value, context) => {
  const seen = new Set<string>();
  value.entries.forEach((entry, index) => {
    if (seen.has(entry.offeringEnrollmentId)) {
      context.addIssue({ code: "custom", path: ["entries", index, "offeringEnrollmentId"],
        message: "Duplicate offeringEnrollmentId" });
    }
    seen.add(entry.offeringEnrollmentId);
  });
});

export const updateAttendanceResponseSchema = z.object({
  changed: z.array(z.object({
    offeringEnrollmentId: z.string().guid(), status: attendanceStatusSchema,
  }).strict()),
  clearedOfferingEnrollmentIds: z.array(z.string().guid()),
  unchangedOfferingEnrollmentIds: z.array(z.string().guid()),
}).strict();

export const listMyAttendanceQuerySchema = z.object({
  status: attendanceStatusSchema.optional(), subjectOfferingId: z.string().guid().optional(),
  dateFrom: civilDateSchema.optional(), dateTo: civilDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict().superRefine((value, context) => {
  if ((value.dateFrom === undefined) !== (value.dateTo === undefined)) {
    context.addIssue({ code: "custom", path: ["dateFrom"], message: "dateFrom and dateTo must be provided together" });
    return;
  }
  if (value.dateFrom && value.dateTo) {
    const start = new Date(`${value.dateFrom}T00:00:00Z`);
    const end = new Date(`${value.dateTo}T00:00:00Z`);
    const days = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
    if (days < 1 || days > 366) {
      context.addIssue({ code: "custom", path: ["dateTo"], message: "Date range must be 1 to 366 days" });
    }
  }
});

export const myAttendanceResponseSchema = z.object({
  attendance: z.array(z.object({
    id: z.string().guid(), status: attendanceStatusSchema,
    createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
    session: z.object({
      id: z.string().guid(), date: civilDateSchema, startTime: z.string(), endTime: z.string(),
      status: z.enum(["scheduled", "cancelled"]), subject: subjectSchema,
      sessionType: sessionTypeSummarySchema.nullable(),
    }).strict(),
  }).strict()),
  limit: z.number().int(), offset: z.number().int(), hasMore: z.boolean(),
}).strict();

export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;
export type ListAttendanceRosterQuery = z.infer<typeof listAttendanceRosterQuerySchema>;
export type AttendanceRosterResponse = z.infer<typeof attendanceRosterResponseSchema>;
export type UpdateAttendanceRequest = z.infer<typeof updateAttendanceRequestSchema>;
export type UpdateAttendanceResponse = z.infer<typeof updateAttendanceResponseSchema>;
export type ListMyAttendanceQuery = z.infer<typeof listMyAttendanceQuerySchema>;
export type MyAttendanceResponse = z.infer<typeof myAttendanceResponseSchema>;
