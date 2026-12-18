import { z } from "zod";
import {
  attendanceRiskStateSchema,
  type AttendanceRiskState,
} from "@education-template/shared";

/**
 * Phase 8 — Prompt 2: Attendance Risk / Threshold Engine V2 schemas.
 *
 * Source audit (absolute rule — invent nothing):
 * - The repository defines NO numeric attendance risk threshold anywhere
 *   (migrations, seeds, env, docs: zero source matches). Therefore this
 *   engine ships with NO default threshold values. Policy rows are created
 *   only by explicit institution configuration (PUT), never backfilled.
 * - Threshold DIMENSIONS are named by the Phase-8 program itself:
 *   "Configurable absence warning thresholds" (Prompt-1 deferral record,
 *   PHASE-8-FINAL-SUMMARY line 31) and the Prompt-2 title
 *   ("ATTENDANCE-RATE THRESHOLDS WHERE REQUIRED + ABSENCE-COUNT THRESHOLDS
 *   WHERE REQUIRED"). Exactly two dimensions are modelled:
 *   attendance-rate (%) and absence-count (count).
 * - Missing policy behavior: risk evaluates to `not_evaluable` with an
 *   explicit reason. Never a silent `safe`, never a fabricated number.
 */

/** Risk states. Two evaluable states + one non-evaluable state. No invented severity ladders. */
export const riskStateSchema = attendanceRiskStateSchema;
export type RiskState = AttendanceRiskState;

/** Why evaluation could not produce a state. Closed enum. */
export const riskReasonSchema = z.enum([
  "no_policy",
  "policy_disabled",
  "thresholds_unconfigured",
  "no_current_academic_year",
  "no_countable_sessions",
  "metrics_incomplete",
]);
export type RiskReason = z.infer<typeof riskReasonSchema>;

/** Rule identifiers — the only two source-named threshold dimensions. */
export const riskRuleIdSchema = z.enum([
  "attendance_rate_below_threshold",
  "absence_count_at_or_above_threshold",
]);
export type RiskRuleId = z.infer<typeof riskRuleIdSchema>;

/**
 * Institution attendance risk policy (configuration, not code).
 *
 * Validation encodes the SEMANTICS of a warning threshold, not values:
 * - attendanceRateThreshold: exclusive of 0 (a "below 0%" rule can never fire
 *   and would be meaningless configuration), inclusive of 100. Breach rule:
 *   student attendance rate strictly BELOW the threshold.
 * - absenceCountThreshold: integer >= 1. Breach rule: recorded absences at or
 *   ABOVE the threshold, within the evaluation scope (current academic year
 *   to date).
 * - null on either dimension = that dimension is unconfigured (NOT a default).
 * - enabled=false (the row-creation default) = policy does not evaluate.
 */
export const attendanceRiskPolicyInputSchema = z
  .object({
    enabled: z.boolean(),
    attendanceRateThreshold: z.number().min(0.01).max(100).nullable(),
    absenceCountThreshold: z.number().int().min(1).nullable(),
  })
  .strict();

export type AttendanceRiskPolicyInput = z.infer<typeof attendanceRiskPolicyInputSchema>;

export const attendanceRiskPolicySchema = attendanceRiskPolicyInputSchema.extend({
  institutionId: z.string().guid(),
  updatedByMembershipId: z.string().guid().nullable(),
  updatedAt: z.string(),
});

export type AttendanceRiskPolicyDto = z.infer<typeof attendanceRiskPolicySchema>;

/** Metrics snapshot consumed by the evaluator (all fields server-derived). */
export const riskInputsSchema = z.object({
  attendanceRate: z.number().nullable(),
  absenceCount: z.number().int().nonnegative(),
  countableSessions: z.number().int().nonnegative(),
  calculationState: z.enum(["VALID", "NO_COUNTABLE_SESSIONS", "INCOMPLETE_DATA"]),
  academicYearId: z.string().guid().nullable(),
  scopeFrom: z.string().nullable(),
  scopeTo: z.string().nullable(),
});
export type RiskInputs = z.infer<typeof riskInputsSchema>;

export const skippedRuleSchema = z.object({
  rule: riskRuleIdSchema,
  reason: z.enum(["rule_unconfigured", "incomplete_data", "rate_unavailable"]),
});
export type SkippedRule = z.infer<typeof skippedRuleSchema>;

/** One canonical risk evaluation — derived, never persisted as authority. */
export const riskEvaluationSchema = z.object({
  studentMembershipId: z.string().guid(),
  riskState: riskStateSchema,
  reason: riskReasonSchema.nullable(),
  breachedRules: z.array(riskRuleIdSchema),
  evaluatedRules: z.array(riskRuleIdSchema),
  skippedRules: z.array(skippedRuleSchema),
  inputs: riskInputsSchema.nullable(),
  policy: z
    .object({
      enabled: z.boolean(),
      attendanceRateThreshold: z.number().nullable(),
      absenceCountThreshold: z.number().int().nullable(),
    })
    .nullable(),
  evaluatedAt: z.string(),
});

export type RiskEvaluationDto = z.infer<typeof riskEvaluationSchema>;

export const riskQuerySchema = z
  .object({
    studentId: z.string().guid().optional(),
  })
  .strict();

export const riskRosterQuerySchema = z
  .object({
    offeringId: z.string().guid(),
  })
  .strict();

export const riskRosterResponseSchema = z.object({
  offeringId: z.string().guid(),
  items: z.array(
    z.object({
      studentMembershipId: z.string().guid(),
      displayName: z.string().nullable(),
      risk: riskEvaluationSchema,
    }),
  ),
  evaluatedAt: z.string(),
});

export type RiskRosterResponse = z.infer<typeof riskRosterResponseSchema>;
