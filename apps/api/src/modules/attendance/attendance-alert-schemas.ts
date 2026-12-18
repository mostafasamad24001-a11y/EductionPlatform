import { z } from "zod";
import { riskRuleIdSchema } from "./attendance-risk-schemas.js";

/**
 * Phase 8 — Prompt 3: Attendance Alert Lifecycle V2 schemas.
 *
 * Layer separation (absolute rule):
 *   RISK STATE (derived, Prompt 2) ≠ ALERT EVENT (persisted, Prompt 3)
 *   ≠ NOTIFICATION RECORD (Notification V1 — bridge N/A for attendance, see below)
 *   ≠ DELIVERY (later prompts) ≠ EMAIL/SMS/PUSH (never in this prompt).
 *
 * Source audit for recipients/bridges:
 * - Notification V1 defines exactly four frozen event types
 *   (assignment/assessment/grade/content published) and NOTIFICATIONS-PLAN.md
 *   line 383 explicitly records "Attendance recorded — high volume, low
 *   student value per notification" as excluded from V1. No attendance event
 *   type exists in source; extending V1's frozen contract or inventing a
 *   recipient policy for risk alerts would be unsourced. => V1 bridge: N/A,
 *   zero Notification records are created by this prompt.
 * - Guardian/Parent model: zero schema/roadmap evidence in the repository
 *   (roadmap audit: "Zero planning evidence"). => Guardian: N/A, never
 *   referenced, never invented from emergency contacts.
 * - Alert visibility is therefore READ-SIDE RBAC ONLY (attendance.read,
 *   scoped per role below in the routes).
 */

/** The only source-backed alert trigger: a risk evaluation that crossed into `at_risk`. */
export const attendanceAlertTypeSchema = z.enum(["attendance_risk_threshold"]);
export type AttendanceAlertType = z.infer<typeof attendanceAlertTypeSchema>;

export const attendanceAlertStatusSchema = z.enum(["open", "resolved"]);

/**
 * Resolution reasons — every alert row is opened by a crossing and closed by
 * a subsequent mutation-triggered re-evaluation. No other transitions exist.
 */
export const alertResolutionReasonSchema = z.enum(["risk_cleared", "risk_not_evaluable"]);

/** One persisted alert event with full provenance (metrics + policy snapshot). */
export const attendanceAlertSchema = z.object({
  id: z.string().guid(),
  studentMembershipId: z.string().guid(),
  studentDisplayName: z.string().nullable(),
  alertType: attendanceAlertTypeSchema,
  status: attendanceAlertStatusSchema,
  riskStateAtTrigger: z.literal("at_risk"),
  breachedRules: z.array(riskRuleIdSchema).min(1),
  attendanceRateAtTrigger: z.number().nullable(),
  absenceCountAtTrigger: z.number().int().nonnegative(),
  countableSessionsAtTrigger: z.number().int().nonnegative(),
  calculationStateAtTrigger: z.enum(["VALID", "INCOMPLETE_DATA"]),
  policyAttendanceRateThreshold: z.number().nullable(),
  policyAbsenceCountThreshold: z.number().int().nullable(),
  academicYearId: z.string().guid(),
  triggerMembershipId: z.string().guid().nullable(),
  openedAt: z.string(),
  resolvedAt: z.string().nullable(),
  resolutionReason: alertResolutionReasonSchema.nullable(),
});

export type AttendanceAlertDto = z.infer<typeof attendanceAlertSchema>;

/**
 * List query. `cursor` is a keyset cursor over (opened_at DESC, id DESC) —
 * stable ordering independent of inserts, so alert listing never mutates and
 * never re-reads a page twice during pagination.
 */
export const listAttendanceAlertsQuerySchema = z
  .object({
    status: z.enum(["open", "resolved", "all"]).default("open"),
    studentId: z.string().guid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/, "cursor must be an opaque base64url token")
      .optional(),
  })
  .strict();

export type ListAttendanceAlertsQuery = z.infer<typeof listAttendanceAlertsQuerySchema>;

export const listAttendanceAlertsResponseSchema = z.object({
  items: z.array(attendanceAlertSchema),
  nextCursor: z.string().nullable(),
});

export type ListAttendanceAlertsResponse = z.infer<typeof listAttendanceAlertsResponseSchema>;
