import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { AttendanceStatus } from "@education-template/shared";
import {
  computeStudentSummary,
} from "./attendance-intelligence.service.js";
import {
  AttendanceSourceLimitExceededError,
  countableSessionPredicate,
} from "./attendance-intelligence.read-model.js";
import type {
  AttendanceRiskPolicyDto,
  AttendanceRiskPolicyInput,
  RiskEvaluationDto,
  RiskReason,
  RiskRuleId,
  RiskState,
  SkippedRule,
} from "./attendance-risk-schemas.js";

/**
 * Phase 8 — Prompt 2: Attendance Risk / Threshold Engine V2.
 *
 * ONE canonical risk authority for the platform:
 * - Consumes Prompt-1 metrics (attendance-intelligence.service.ts) only.
 * - Applies the institution's explicit Attendance Risk Policy (no code
 *   defaults, no invented values — see attendance-risk-schemas.ts).
 * - Pure evaluation: evaluateAttendanceRisk() has no DB access and no side
 *   effects. Reads of risk NEVER persist anything; persistence belongs to the
 *   Prompt-3 alert lifecycle (attendance-alert.service.ts) and runs only on
 *   attendance mutations.
 *
 * Evaluation scope (source-backed): the institution's CURRENT academic year
 * (`academic_years.lifecycle_status = 'current'`, an explicit source column —
 * not a guessed date range), evaluated to the as-of date. Countable sessions
 * exclude cancelled sessions, future dates, dates outside the academic year,
 * and institution holidays whose source category is `institution_closure` or
 * `academic_break` (`holidays` table — Phase-4 calendar domain; sessions on
 * an `instructional_exception` date remain countable, because that source
 * category denotes an instructional day).
 */

// ---------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------

export type AttendanceRiskPolicy = AttendanceRiskPolicyDto;

function parseNumeric(value: string | number | null): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type PolicyRow = {
  institution_id: string;
  enabled: boolean;
  attendance_rate_threshold: string | number | null;
  absence_count_threshold: number | null;
  updated_by_membership_id: string | null;
  updated_at: Date | string;
};

function toPolicy(row: PolicyRow): AttendanceRiskPolicy {
  return {
    institutionId: row.institution_id,
    enabled: row.enabled,
    attendanceRateThreshold: parseNumeric(row.attendance_rate_threshold),
    absenceCountThreshold: row.absence_count_threshold === null ? null : Number(row.absence_count_threshold),
    updatedByMembershipId: row.updated_by_membership_id,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

const POLICY_COLUMNS = sql`institution_id, enabled, attendance_rate_threshold, absence_count_threshold, updated_by_membership_id, updated_at`;

/** Resolves the institution's risk policy. `null` = NO ROW = no policy (not_evaluable). */
export async function resolveAttendanceRiskPolicy(
  db: DbExecutor,
  institutionId: string,
): Promise<AttendanceRiskPolicy | null> {
  const rows = await db.execute<PolicyRow>(sql`
    SELECT ${POLICY_COLUMNS}
    FROM attendance_risk_policies
    WHERE institution_id = ${institutionId}
  `);
  const row = rows[0];
  return row ? toPolicy(row) : null;
}

/**
 * Creates or replaces the institution's risk policy (single row per
 * institution; ON CONFLICT keeps the write idempotent under concurrency).
 * The caller route has already validated the input shape (strict zod).
 */
export async function upsertAttendanceRiskPolicy(
  db: DbExecutor,
  institutionId: string,
  input: AttendanceRiskPolicyInput,
  updatedByMembershipId: string,
): Promise<AttendanceRiskPolicy> {
  const rows = await db.execute<PolicyRow>(sql`
    INSERT INTO attendance_risk_policies (
      institution_id, enabled, attendance_rate_threshold,
      absence_count_threshold, updated_by_membership_id
    )
    VALUES (
      ${institutionId}, ${input.enabled}, ${input.attendanceRateThreshold},
      ${input.absenceCountThreshold}, ${updatedByMembershipId}
    )
    ON CONFLICT (institution_id) DO UPDATE SET
      enabled = EXCLUDED.enabled,
      attendance_rate_threshold = EXCLUDED.attendance_rate_threshold,
      absence_count_threshold = EXCLUDED.absence_count_threshold,
      updated_by_membership_id = EXCLUDED.updated_by_membership_id,
      updated_at = now()
    RETURNING ${POLICY_COLUMNS}
  `);
  const row = rows[0];
  if (!row) throw new Error("Attendance risk policy upsert returned no row");
  return toPolicy(row);
}

// ---------------------------------------------------------------------------
// Scope + metrics (Prompt-1 formulas, resolved for one student)
// ---------------------------------------------------------------------------

/** Current-academic-year evaluation scope, resolved to an as-of date. */
export interface RiskScope {
  academicYearId: string;
  from: string;
  to: string;
}

export interface StudentRiskMetrics {
  studentMembershipId: string;
  scope: RiskScope;
  countableSessions: number;
  records: Array<{ status: AttendanceStatus }>;
  attendanceRate: number | null;
  absenceCount: number;
  calculationState: "VALID" | "NO_COUNTABLE_SESSIONS" | "INCOMPLETE_DATA";
}

export interface RiskMetricsResult {
  scope: RiskScope | null;
  metrics: StudentRiskMetrics | null;
  /**
   * Why metrics are absent. The policy reasons are used by the mutation hook
   * when it skips the metrics query entirely (evaluation short-circuits on the
   * policy before ever reading metrics).
   */
  unavailableReason:
    | "no_current_academic_year"
    | "no_policy"
    | "policy_disabled"
    | "thresholds_unconfigured"
    | null;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Resolves the evaluation scope: the source-flagged current academic year
 * containing the as-of date. `null` = no current academic year = risk is not
 * evaluable (never a guessed date range).
 */
export async function resolveCurrentRiskScope(
  db: DbExecutor,
  institutionId: string,
  asOf: Date,
): Promise<RiskScope | null> {
  const asOfDate = isoDate(asOf);
  const rows = await db.execute<{ id: string; start_date: string; end_date: string }>(sql`
    SELECT id, start_date, end_date
    FROM academic_years
    WHERE institution_id = ${institutionId}
      AND status = 'active'
      AND lifecycle_status = 'current'
      AND start_date <= ${asOfDate}::date
      AND end_date >= ${asOfDate}::date
    ORDER BY start_date ASC
    LIMIT 1
  `);
  const row = rows[0];
  if (!row) return null;
  return {
    academicYearId: row.id,
    from: String(row.start_date).slice(0, 10),
    to: String(row.end_date).slice(0, 10) < asOfDate ? String(row.end_date).slice(0, 10) : asOfDate,
  };
}

/** Shared countable-session / records predicate for one student inside a scope. */
function scopedStudentSessions(institutionId: string, studentMembershipId: string, scope: RiskScope) {
  return sql`
    FROM scheduled_sessions ss
    JOIN offering_enrollments oe
      ON oe.institution_id = ss.institution_id
     AND oe.subject_offering_id = ss.subject_offering_id
     AND oe.institution_membership_id = ${studentMembershipId}
     AND oe.status = 'active'
    WHERE ss.institution_id = ${institutionId}
      ${countableSessionPredicate(institutionId, scope.from, scope.to)}
  `;
}

/**
 * Computes Prompt-1 metrics for one student inside the given scope.
 * Records and countable sessions use the SAME predicate, so recorded
 * attendance is always a subset of the denominator.
 */
export async function computeStudentRiskMetricsInScope(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
  scope: RiskScope,
  maxSourceRecords?: number,
): Promise<StudentRiskMetrics> {
  const countableRows = await db.execute<{ countableSessions: number }>(sql`
    SELECT count(*)::int AS "countableSessions"
    ${scopedStudentSessions(institutionId, studentMembershipId, scope)}
  `);
  const countableSessions = countableRows[0]?.countableSessions ?? 0;

  // Recorded statuses for the SAME scoped sessions (records ⊆ countable set).
  const statuses = countableSessions > 0
    ? await db.execute<{ status: AttendanceStatus }>(sql`
        SELECT ar.status
        FROM attendance_records ar
        JOIN scheduled_sessions ss
          ON ss.institution_id = ar.institution_id
         AND ss.id = ar.scheduled_session_id
        JOIN offering_enrollments oe
          ON oe.institution_id = ar.institution_id
         AND oe.id = ar.offering_enrollment_id
        WHERE ar.institution_id = ${institutionId}
          AND oe.institution_membership_id = ${studentMembershipId}
          AND oe.status = 'active'
          ${countableSessionPredicate(institutionId, scope.from, scope.to)}
          ${maxSourceRecords === undefined ? sql`` : sql`LIMIT ${maxSourceRecords + 1}`}
      `)
    : [];
  if (maxSourceRecords !== undefined && statuses.length > maxSourceRecords) {
    throw new AttendanceSourceLimitExceededError();
  }

  const records = statuses.map((row) => ({ status: row.status }));
  const summary = computeStudentSummary(
    studentMembershipId,
    records,
    countableSessions,
    { from: scope.from, to: scope.to },
    false, // absenceIncludesLate: Prompt-1 default (LATE is not an absence without source policy)
  );

  return {
    studentMembershipId,
    scope,
    countableSessions,
    records,
    attendanceRate: summary.attendanceRate,
    absenceCount: summary.absentCount,
    calculationState: summary.calculationState,
  };
}

/** Resolves scope + metrics for one student in a single call. */
export async function computeStudentRiskMetrics(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
  asOf: Date = new Date(),
  maxSourceRecords?: number,
): Promise<RiskMetricsResult> {
  const scope = await resolveCurrentRiskScope(db, institutionId, asOf);
  if (!scope) {
    return { scope: null, metrics: null, unavailableReason: "no_current_academic_year" };
  }
  const metrics = await computeStudentRiskMetricsInScope(
    db,
    institutionId,
    studentMembershipId,
    scope,
    maxSourceRecords,
  );
  return { scope, metrics, unavailableReason: null };
}

// ---------------------------------------------------------------------------
// Pure evaluation (no DB, no side effects)
// ---------------------------------------------------------------------------

export interface EvaluateRiskInput {
  studentMembershipId: string;
  policy: AttendanceRiskPolicy | null;
  result: RiskMetricsResult;
  evaluatedAt?: Date;
}

/**
 * Applies the policy to metrics.
 *
 * Composition semantics (documented decisions, no invented values):
 * - Breach of ANY configured, evaluable rule => `at_risk` (independent warning
 *   rules; a configured rule that passes must not mask one that breaches).
 * - `safe` requires at least one evaluated rule with no breach; skipped rules
 *   are reported explicitly so consumers can see incompleteness.
 * - `not_evaluable` whenever no rule can be evaluated (missing/disabled/
 *   unconfigured policy, no current academic year, no countable sessions, or
 *   every rule skipped). There is NO numeric fallback and NO implicit `safe`.
 */
export function evaluateAttendanceRisk(input: EvaluateRiskInput): RiskEvaluationDto {
  const evaluatedAt = (input.evaluatedAt ?? new Date()).toISOString();
  const { policy, result } = input;

  const base = {
    studentMembershipId: input.studentMembershipId,
    breachedRules: [] as RiskRuleId[],
    evaluatedRules: [] as RiskRuleId[],
    skippedRules: [] as SkippedRule[],
    inputs: result.metrics
      ? {
          attendanceRate: result.metrics.attendanceRate,
          absenceCount: result.metrics.absenceCount,
          countableSessions: result.metrics.countableSessions,
          calculationState: result.metrics.calculationState,
          academicYearId: result.scope?.academicYearId ?? null,
          scopeFrom: result.scope?.from ?? null,
          scopeTo: result.scope?.to ?? null,
        }
      : null,
    policy: policy
      ? {
          enabled: policy.enabled,
          attendanceRateThreshold: policy.attendanceRateThreshold,
          absenceCountThreshold: policy.absenceCountThreshold,
        }
      : null,
    evaluatedAt,
  };

  const notEvaluable = (reason: RiskReason): RiskEvaluationDto => ({
    ...base,
    riskState: "not_evaluable",
    reason,
  });

  if (!policy) return notEvaluable("no_policy");
  if (!policy.enabled) return notEvaluable("policy_disabled");
  if (policy.attendanceRateThreshold === null && policy.absenceCountThreshold === null) {
    return notEvaluable("thresholds_unconfigured");
  }
  if (!result.metrics || !result.scope) return notEvaluable(result.unavailableReason ?? "no_current_academic_year");
  if (result.metrics.countableSessions <= 0) return notEvaluable("no_countable_sessions");

  const metrics = result.metrics;
  const breached: RiskRuleId[] = [];
  const evaluated: RiskRuleId[] = [];
  const skipped: SkippedRule[] = [];

  // Rule 1 — attendance rate strictly below the configured threshold.
  if (policy.attendanceRateThreshold === null) {
    skipped.push({ rule: "attendance_rate_below_threshold", reason: "rule_unconfigured" });
  } else if (metrics.attendanceRate === null || metrics.calculationState !== "VALID") {
    // Rate requires trustworthy recorded data: Prompt-1 rule — missing
    // records are not absences, so an incomplete record set can understate
    // the rate and must never fabricate a breach (or a pass).
    skipped.push({ rule: "attendance_rate_below_threshold", reason: "incomplete_data" });
  } else {
    evaluated.push("attendance_rate_below_threshold");
    if (metrics.attendanceRate < policy.attendanceRateThreshold) {
      breached.push("attendance_rate_below_threshold");
    }
  }

  // Rule 2 — recorded absences at or above the configured count threshold.
  // Counting recorded absences is factual for any record set (missing ≠ absent
  // by Prompt-1 absolute rule), so this rule evaluates on INCOMPLETE_DATA too.
  if (policy.absenceCountThreshold === null) {
    skipped.push({ rule: "absence_count_at_or_above_threshold", reason: "rule_unconfigured" });
  } else {
    evaluated.push("absence_count_at_or_above_threshold");
    if (metrics.absenceCount >= policy.absenceCountThreshold) {
      breached.push("absence_count_at_or_above_threshold");
    }
  }

  if (breached.length > 0) {
    return {
      ...base,
      riskState: "at_risk" satisfies RiskState,
      reason: null,
      breachedRules: breached,
      evaluatedRules: evaluated,
      skippedRules: skipped,
    };
  }

  if (evaluated.length === 0) {
    return {
      ...base,
      riskState: "not_evaluable",
      reason: "metrics_incomplete",
      evaluatedRules: evaluated,
      skippedRules: skipped,
    };
  }

  return {
    ...base,
    riskState: "safe",
    reason: null,
    evaluatedRules: evaluated,
    skippedRules: skipped,
  };
}

/** Convenience: resolve policy + metrics + evaluation for one student (read path). */
export async function evaluateStudentRisk(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
  options: {
    asOf?: Date;
    policy?: AttendanceRiskPolicy | null;
    maxSourceRecords?: number;
  } = {},
): Promise<RiskEvaluationDto> {
  const asOf = options.asOf ?? new Date();
  const policy =
    options.policy !== undefined ? options.policy : await resolveAttendanceRiskPolicy(db, institutionId);
  const result = await computeStudentRiskMetrics(
    db,
    institutionId,
    studentMembershipId,
    asOf,
    options.maxSourceRecords,
  );
  return evaluateAttendanceRisk({ studentMembershipId, policy, result, evaluatedAt: asOf });
}

/**
 * Evaluates a bounded roster with one policy read and batched metric reads.
 * The evaluator remains the canonical pure Phase 8 implementation; this only
 * removes the former per-student query loop.
 */
export async function evaluateStudentRiskRoster(
  db: DbExecutor,
  institutionId: string,
  studentMembershipIds: readonly string[],
  evaluatedAt: Date = new Date(),
  maxSourceRecords?: number,
): Promise<Map<string, RiskEvaluationDto>> {
  const policy = await resolveAttendanceRiskPolicy(db, institutionId);
  const scope = await resolveCurrentRiskScope(db, institutionId, evaluatedAt);
  const results = new Map<string, RiskMetricsResult>();

  if (scope && studentMembershipIds.length > 0) {
    const ids = [...new Set(studentMembershipIds)];
    const membershipIdList = sql.join(ids.map((id) => sql`${id}`), sql`, `);
    const countRows = await db.execute<{
      studentMembershipId: string;
      countableSessions: number;
    }>(sql`
      SELECT oe.institution_membership_id AS "studentMembershipId",
             count(*)::int AS "countableSessions"
      FROM scheduled_sessions ss
      JOIN offering_enrollments oe
        ON oe.institution_id = ss.institution_id
       AND oe.subject_offering_id = ss.subject_offering_id
       AND oe.status = 'active'
      WHERE ss.institution_id = ${institutionId}
        AND oe.institution_membership_id IN (${membershipIdList})
        ${countableSessionPredicate(institutionId, scope.from, scope.to)}
      GROUP BY oe.institution_membership_id
    `);
    const countableByStudent = new Map(
      countRows.map((row) => [row.studentMembershipId, row.countableSessions]),
    );
    const recordRows = await db.execute<{
      studentMembershipId: string;
      status: AttendanceStatus;
    }>(sql`
      SELECT oe.institution_membership_id AS "studentMembershipId", ar.status
      FROM attendance_records ar
      JOIN scheduled_sessions ss
        ON ss.institution_id = ar.institution_id
       AND ss.id = ar.scheduled_session_id
      JOIN offering_enrollments oe
        ON oe.institution_id = ar.institution_id
       AND oe.id = ar.offering_enrollment_id
       AND oe.status = 'active'
      WHERE ar.institution_id = ${institutionId}
        AND oe.institution_membership_id IN (${membershipIdList})
        ${countableSessionPredicate(institutionId, scope.from, scope.to)}
         ${maxSourceRecords === undefined ? sql`` : sql`LIMIT ${maxSourceRecords + 1}`}
    `);
    if (maxSourceRecords !== undefined && recordRows.length > maxSourceRecords) {
      throw new AttendanceSourceLimitExceededError();
    }
    const recordsByStudent = new Map<string, Array<{ status: AttendanceStatus }>>();
    for (const row of recordRows) {
      const bucket = recordsByStudent.get(row.studentMembershipId);
      if (bucket) bucket.push({ status: row.status });
      else recordsByStudent.set(row.studentMembershipId, [{ status: row.status }]);
    }

    for (const studentMembershipId of ids) {
      const countableSessions = countableByStudent.get(studentMembershipId) ?? 0;
      const records = recordsByStudent.get(studentMembershipId) ?? [];
      const summary = computeStudentSummary(
        studentMembershipId,
        records,
        countableSessions,
        { from: scope.from, to: scope.to },
        false,
      );
      results.set(studentMembershipId, {
        scope,
        metrics: {
          studentMembershipId,
          scope,
          countableSessions,
          records,
          attendanceRate: summary.attendanceRate,
          absenceCount: summary.absentCount,
          calculationState: summary.calculationState,
        },
        unavailableReason: null,
      });
    }
  }

  const evaluations = new Map<string, RiskEvaluationDto>();
  for (const studentMembershipId of new Set(studentMembershipIds)) {
    const result = results.get(studentMembershipId) ?? {
      scope,
      metrics: null,
      unavailableReason: scope ? null : "no_current_academic_year",
    };
    evaluations.set(
      studentMembershipId,
      evaluateAttendanceRisk({ studentMembershipId, policy, result, evaluatedAt }),
    );
  }
  return evaluations;
}

// ---------------------------------------------------------------------------
// Roster read model (teacher at-risk roster)
// ---------------------------------------------------------------------------

export interface RiskRosterStudent {
  offeringEnrollmentId: string;
  studentMembershipId: string;
  displayName: string | null;
}

/** Active students enrolled in an offering, ordered for stable roster reads. */
export async function listOfferingStudents(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
  search?: string,
  limit?: number,
): Promise<RiskRosterStudent[]> {
  const trimmedSearch = search?.trim();
  const searchPattern = trimmedSearch
    ? `%${trimmedSearch.replace(/[!%_]/g, "!$&")}%`
    : undefined;
  const rows = await db.execute<{
    offeringEnrollmentId: string;
    studentMembershipId: string;
    displayName: string | null;
  }>(sql`
    SELECT oe.id AS "offeringEnrollmentId",
           im.id AS "studentMembershipId",
           au.display_name AS "displayName"
    FROM offering_enrollments oe
    JOIN institution_memberships im
      ON im.institution_id = oe.institution_id
     AND im.id = oe.institution_membership_id
    JOIN application_users au ON au.id = im.user_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.subject_offering_id = ${offeringId}
      AND oe.status = 'active'
      AND im.status = 'active'
      ${searchPattern === undefined ? sql`` : sql`AND au.display_name ILIKE ${searchPattern} ESCAPE '!'`}
    ORDER BY au.display_name ASC NULLS LAST, im.id ASC
    ${limit === undefined ? sql`` : sql`LIMIT ${limit}`}
  `);
  return rows;
}
