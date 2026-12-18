/**
 * Phase 8 — Prompt 2: Attendance Risk / Threshold Engine V2 (pure tests).
 *
 * These tests pin the evaluation MATRIX and the policy schema semantics.
 * No database is involved: evaluateAttendanceRisk() is pure by design, and
 * every value below is derived from source (program text + schema columns),
 * never from invented defaults.
 */
import { describe, expect, it } from "vitest";
import {
  evaluateAttendanceRisk,
  type AttendanceRiskPolicy,
  type RiskMetricsResult,
  type RiskScope,
  type StudentRiskMetrics,
} from "./attendance-risk.service.js";
import {
  attendanceRiskPolicyInputSchema,
  riskEvaluationSchema,
  riskQuerySchema,
  riskRosterQuerySchema,
} from "./attendance-risk-schemas.js";

const INST = "11111111-1111-4111-8111-111111111111";
const STUDENT = "44444444-4444-4444-8444-444444444444";
const YEAR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const SCOPE: RiskScope = { academicYearId: YEAR, from: "2026-09-01", to: "2026-10-14" };

function metrics(overrides: Partial<StudentRiskMetrics> = {}): StudentRiskMetrics {
  return {
    studentMembershipId: STUDENT,
    scope: SCOPE,
    countableSessions: 20,
    records: [],
    attendanceRate: 95,
    absenceCount: 0,
    calculationState: "VALID",
    ...overrides,
  };
}

function result(overrides: Partial<RiskMetricsResult> = {}): RiskMetricsResult {
  return { scope: SCOPE, metrics: metrics(), unavailableReason: null, ...overrides };
}

function policy(overrides: Partial<AttendanceRiskPolicy> = {}): AttendanceRiskPolicy {
  return {
    institutionId: INST,
    enabled: true,
    attendanceRateThreshold: 90,
    absenceCountThreshold: 3,
    updatedByMembershipId: "22222222-2222-4222-8222-222222222222",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("evaluateAttendanceRisk — not_evaluable guards (never a silent safe)", () => {
  it("is not_evaluable when the institution has no policy row", () => {
    const evaluation = evaluateAttendanceRisk({ studentMembershipId: STUDENT, policy: null, result: result() });
    expect(evaluation.riskState).toBe("not_evaluable");
    expect(evaluation.reason).toBe("no_policy");
    expect(evaluation.breachedRules).toEqual([]);
  });

  it("is not_evaluable while the policy row is disabled", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy({ enabled: false }),
      result: result(),
    });
    expect(evaluation.riskState).toBe("not_evaluable");
    expect(evaluation.reason).toBe("policy_disabled");
  });

  it("is not_evaluable when both threshold dimensions are unconfigured", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy({ attendanceRateThreshold: null, absenceCountThreshold: null }),
      result: result(),
    });
    expect(evaluation.riskState).toBe("not_evaluable");
    expect(evaluation.reason).toBe("thresholds_unconfigured");
  });

  it("is not_evaluable without a current academic year scope", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ scope: null, metrics: null, unavailableReason: "no_current_academic_year" }),
    });
    expect(evaluation.riskState).toBe("not_evaluable");
    expect(evaluation.reason).toBe("no_current_academic_year");
    expect(evaluation.inputs).toBeNull();
  });

  it("is not_evaluable when there are no countable sessions", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ metrics: metrics({ countableSessions: 0, attendanceRate: null }) }),
    });
    expect(evaluation.riskState).toBe("not_evaluable");
    expect(evaluation.reason).toBe("no_countable_sessions");
  });
});

describe("evaluateAttendanceRisk — breach matrix", () => {
  it("breaches the rate rule when the rate is strictly below the threshold", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ metrics: metrics({ attendanceRate: 89.99, absenceCount: 0 }) }),
    });
    expect(evaluation.riskState).toBe("at_risk");
    expect(evaluation.breachedRules).toEqual(["attendance_rate_below_threshold"]);
    expect(evaluation.evaluatedRules).toEqual([
      "attendance_rate_below_threshold",
      "absence_count_at_or_above_threshold",
    ]);
    expect(evaluation.reason).toBeNull();
  });

  it("does NOT breach the rate rule when the rate EQUALS the threshold (strictly-below boundary)", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ metrics: metrics({ attendanceRate: 90, absenceCount: 0 }) }),
    });
    expect(evaluation.riskState).toBe("safe");
    expect(evaluation.breachedRules).toEqual([]);
  });

  it("breaches the count rule when absences EQUAL the threshold (at-or-above boundary)", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ metrics: metrics({ attendanceRate: 95, absenceCount: 3 }) }),
    });
    expect(evaluation.riskState).toBe("at_risk");
    expect(evaluation.breachedRules).toEqual(["absence_count_at_or_above_threshold"]);
  });

  it("reports BOTH rules when both breach (OR-composition; neither masks the other)", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ metrics: metrics({ attendanceRate: 50, absenceCount: 9 }) }),
    });
    expect(evaluation.riskState).toBe("at_risk");
    expect(evaluation.breachedRules).toEqual([
      "attendance_rate_below_threshold",
      "absence_count_at_or_above_threshold",
    ]);
  });

  it("skips an unconfigured rule and stays safe on the evaluated one", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy({ absenceCountThreshold: null }),
      result: result({ metrics: metrics({ attendanceRate: 95, absenceCount: 99 }) }),
    });
    expect(evaluation.riskState).toBe("safe");
    expect(evaluation.skippedRules).toEqual([
      { rule: "absence_count_at_or_above_threshold", reason: "rule_unconfigured" },
    ]);
    expect(evaluation.evaluatedRules).toEqual(["attendance_rate_below_threshold"]);
  });

  it("skips the rate rule on INCOMPLETE_DATA but still evaluates the count rule", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({
        metrics: metrics({ calculationState: "INCOMPLETE_DATA", attendanceRate: 40, absenceCount: 1 }),
      }),
    });
    // The rate would have breached, but incomplete records must never
    // fabricate a breach; the count rule passes (1 < 3).
    expect(evaluation.riskState).toBe("safe");
    expect(evaluation.skippedRules).toEqual([
      { rule: "attendance_rate_below_threshold", reason: "incomplete_data" },
    ]);
    expect(evaluation.evaluatedRules).toEqual(["absence_count_at_or_above_threshold"]);
  });

  it("breaches via the count rule on INCOMPLETE_DATA when absences reach the threshold", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ metrics: metrics({ calculationState: "INCOMPLETE_DATA", absenceCount: 3 }) }),
    });
    expect(evaluation.riskState).toBe("at_risk");
    expect(evaluation.breachedRules).toEqual(["absence_count_at_or_above_threshold"]);
  });

  it("is not_evaluable when every configured rule is skipped (metrics_incomplete)", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy({ absenceCountThreshold: null }),
      result: result({ metrics: metrics({ calculationState: "INCOMPLETE_DATA", attendanceRate: 95 }) }),
    });
    expect(evaluation.riskState).toBe("not_evaluable");
    expect(evaluation.reason).toBe("metrics_incomplete");
  });
});

describe("evaluateAttendanceRisk — DTO contract", () => {
  it("echoes the exact inputs and policy snapshot used for the decision", () => {
    const evaluation = evaluateAttendanceRisk({
      studentMembershipId: STUDENT,
      policy: policy(),
      result: result({ metrics: metrics({ attendanceRate: 55, absenceCount: 2, countableSessions: 17 }) }),
      evaluatedAt: new Date("2026-10-14T12:00:00.000Z"),
    });
    expect(evaluation.inputs).toEqual({
      attendanceRate: 55,
      absenceCount: 2,
      countableSessions: 17,
      calculationState: "VALID",
      academicYearId: YEAR,
      scopeFrom: SCOPE.from,
      scopeTo: SCOPE.to,
    });
    expect(evaluation.policy).toEqual({
      enabled: true,
      attendanceRateThreshold: 90,
      absenceCountThreshold: 3,
    });
    expect(evaluation.evaluatedAt).toBe("2026-10-14T12:00:00.000Z");
    riskEvaluationSchema.parse(evaluation);
  });
});

describe("risk policy + query schema validation", () => {
  it("accepts unconfigured dimensions (null) and valid bounds", () => {
    expect(
      attendanceRiskPolicyInputSchema.parse({
        enabled: true,
        attendanceRateThreshold: null,
        absenceCountThreshold: null,
      }),
    ).toEqual({ enabled: true, attendanceRateThreshold: null, absenceCountThreshold: null });
    expect(
      attendanceRiskPolicyInputSchema.parse({
        enabled: false,
        attendanceRateThreshold: 0.01,
        absenceCountThreshold: 1,
      }),
    ).toEqual({ enabled: false, attendanceRateThreshold: 0.01, absenceCountThreshold: 1 });
    expect(
      attendanceRiskPolicyInputSchema.parse({
        enabled: true,
        attendanceRateThreshold: 100,
        absenceCountThreshold: 999,
      }),
    ).toBeTruthy();
  });

  it("rejects out-of-bounds or non-integer thresholds", () => {
    const base = { enabled: true, absenceCountThreshold: null };
    expect(() => attendanceRiskPolicyInputSchema.parse({ ...base, attendanceRateThreshold: 0 })).toThrow();
    expect(() => attendanceRiskPolicyInputSchema.parse({ ...base, attendanceRateThreshold: 0.009 })).toThrow();
    expect(() => attendanceRiskPolicyInputSchema.parse({ ...base, attendanceRateThreshold: 100.01 })).toThrow();
    expect(() => attendanceRiskPolicyInputSchema.parse({ ...base, attendanceRateThreshold: -5 })).toThrow();
    const baseRate = { enabled: true, attendanceRateThreshold: null };
    expect(() => attendanceRiskPolicyInputSchema.parse({ ...baseRate, absenceCountThreshold: 0 })).toThrow();
    expect(() => attendanceRiskPolicyInputSchema.parse({ ...baseRate, absenceCountThreshold: 1.5 })).toThrow();
    expect(() =>
      attendanceRiskPolicyInputSchema.parse({ ...baseRate, absenceCountThreshold: -1 }),
    ).toThrow();
  });

  it("rejects unknown keys (no silently-ignored configuration)", () => {
    expect(() =>
      attendanceRiskPolicyInputSchema.parse({
        enabled: true,
        attendanceRateThreshold: 90,
        absenceCountThreshold: 3,
        defaultThreshold: 50,
      }),
    ).toThrow();
  });

  it("validates risk/alert read queries", () => {
    expect(riskQuerySchema.parse({})).toEqual({});
    expect(riskQuerySchema.parse({ studentId: STUDENT })).toEqual({ studentId: STUDENT });
    expect(() => riskQuerySchema.parse({ studentId: "not-a-uuid" })).toThrow();
    expect(() => riskQuerySchema.parse({ studentId: STUDENT, extra: 1 })).toThrow();
    expect(riskRosterQuerySchema.parse({ offeringId: STUDENT })).toEqual({ offeringId: STUDENT });
    expect(() => riskRosterQuerySchema.parse({})).toThrow();
  });
});
