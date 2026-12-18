import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  computeStudentRiskMetricsInScope,
  evaluateAttendanceRisk,
  resolveAttendanceRiskPolicy,
  resolveCurrentRiskScope,
} from "./attendance-risk.service.js";
import type { AttendanceRiskPolicy, RiskMetricsResult, RiskScope } from "./attendance-risk.service.js";
import type { RiskEvaluationDto, RiskRuleId } from "./attendance-risk-schemas.js";
import type {
  AttendanceAlertDto,
  AttendanceAlertType,
  ListAttendanceAlertsQuery,
  ListAttendanceAlertsResponse,
} from "./attendance-alert-schemas.js";

/**
 * Phase 8 — Prompt 3: Attendance Alert Lifecycle V2.
 *
 * Trigger matrix (the ONLY transitions that exist — every row is source-derived):
 *
 *   evaluation riskState | open alert exists | outcome
 *   -------------------- | ----------------- | ----------------------------------
 *   at_risk              | no                | CREATE alert (threshold crossing)
 *   at_risk              | yes               | none  (semantic dedupe: one open
 *   -------------------- |                   |        warning per episode)
 *   safe                 | yes               | resolve(reason=risk_cleared)
 *   safe                 | no                | none
 *   not_evaluable        | yes               | resolve(reason=risk_not_evaluable)
 *   not_evaluable        | no                | none
 *
 * Absolute rules enforced by construction:
 * - Reads never mutate: nothing in this module is reachable from a GET path
 *   except `listAttendanceAlerts` (pure SELECT). Creation/resolution happens
 *   ONLY through `sync*` functions, which attendance.service.ts calls inside
 *   the attendance MUTATION transaction.
 * - Semantic dedupe (not text, not time-window): the database enforces one
 *   OPEN alert per (institution_id, student_membership_id, alert_type) via a
 *   partial UNIQUE index (migration 0039), and the INSERT uses
 *   ON CONFLICT ... DO NOTHING. Concurrent mutations therefore cannot create
 *   duplicate warnings; page refreshes and repeated evaluations are no-ops.
 * - Current risk stays derived from Prompt-1 metrics + Prompt-2 evaluation.
 *   An alert cursor/history row is NEVER consulted to decide risk — only to
 *   decide whether an episode is already open.
 * - No Notification records, no recipients, no delivery, no Guardian (see
 *   attendance-alert-schemas.ts for the source evidence).
 */

export const ATTENDANCE_ALERT_TYPE: AttendanceAlertType = "attendance_risk_threshold";

// ---------------------------------------------------------------------------
// Pure transition resolution (unit-testable without a database)
// ---------------------------------------------------------------------------

export interface OpenAlertRow {
  id: string;
  institutionId: string;
  studentMembershipId: string;
  alertType: AttendanceAlertType;
  status: "open";
}

export interface AlertCreatePayload {
  breachedRules: RiskRuleId[];
  attendanceRateAtTrigger: number | null;
  absenceCountAtTrigger: number;
  countableSessionsAtTrigger: number;
  calculationStateAtTrigger: "VALID" | "INCOMPLETE_DATA";
  policyAttendanceRateThreshold: number | null;
  policyAbsenceCountThreshold: number | null;
  academicYearId: string;
}

export type AlertTransition =
  | { action: "none" }
  | { action: "create"; payload: AlertCreatePayload }
  | { action: "resolve"; alertId: string; reason: "risk_cleared" | "risk_not_evaluable" };

/**
 * Decides the alert-lifecycle transition for one mutation-triggered
 * evaluation. Pure: no DB access, no timestamps of its own — the caller
 * supplies the evaluation and the currently-open alert (if any).
 */
export function resolveAlertTransition(
  evaluation: RiskEvaluationDto,
  openAlert: OpenAlertRow | null,
): AlertTransition {
  const inputs = evaluation.inputs;

  if (
    evaluation.riskState === "at_risk" &&
    inputs !== null &&
    inputs.academicYearId !== null &&
    inputs.calculationState !== "NO_COUNTABLE_SESSIONS"
  ) {
    // Crossing (or continuing) into at_risk.
    if (openAlert) {
      // Semantic dedupe: the episode is already open — refreshes, repeated
      // reads, and concurrent re-evaluations produce NO additional alert.
      return { action: "none" };
    }
    return {
      action: "create",
      payload: {
        breachedRules: evaluation.breachedRules,
        attendanceRateAtTrigger: inputs.attendanceRate,
        absenceCountAtTrigger: inputs.absenceCount,
        countableSessionsAtTrigger: inputs.countableSessions,
        calculationStateAtTrigger: inputs.calculationState,
        policyAttendanceRateThreshold: evaluation.policy?.attendanceRateThreshold ?? null,
        policyAbsenceCountThreshold: evaluation.policy?.absenceCountThreshold ?? null,
        academicYearId: inputs.academicYearId,
      },
    };
  }

  if (openAlert) {
    return {
      action: "resolve",
      alertId: openAlert.id,
      reason: evaluation.riskState === "safe" ? "risk_cleared" : "risk_not_evaluable",
    };
  }

  return { action: "none" };
}

// ---------------------------------------------------------------------------
// Sync context (loaded once per mutation, shared across students)
// ---------------------------------------------------------------------------

export interface AlertSyncContext {
  asOf: Date;
  policy: AttendanceRiskPolicy | null;
  scope: RiskScope | null;
}

/**
 * True when an enabled policy has at least one configured threshold — the only
 * case where metrics can change the evaluation. Otherwise
 * evaluateAttendanceRisk short-circuits on the policy itself before ever
 * reading metrics, so the mutation hook skips the scope/metrics queries.
 */
function policyCanTriggerEvaluation(
  policy: AttendanceRiskPolicy | null,
): policy is AttendanceRiskPolicy {
  return (
    policy !== null &&
    policy.enabled &&
    (policy.attendanceRateThreshold !== null || policy.absenceCountThreshold !== null)
  );
}

export async function loadAlertSyncContext(
  db: DbExecutor,
  institutionId: string,
  asOf: Date = new Date(),
): Promise<AlertSyncContext> {
  const policy = await resolveAttendanceRiskPolicy(db, institutionId);
  // The academic-year scope is only ever consumed by the metrics query, and
  // metrics only matter when the policy can trigger an at_risk evaluation.
  const scope = policyCanTriggerEvaluation(policy)
    ? await resolveCurrentRiskScope(db, institutionId, asOf)
    : null;
  return { asOf, policy, scope };
}

export interface AlertSyncOutcome {
  studentMembershipId: string;
  action: "create" | "resolve" | "none";
  alertId: string | null;
  evaluation: RiskEvaluationDto;
}

async function findOpenAlert(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
): Promise<OpenAlertRow | null> {
  const rows = await db.execute<{
    id: string;
    institution_id: string;
    student_membership_id: string;
    alert_type: AttendanceAlertType;
    status: "open";
  }>(sql`
    SELECT id, institution_id, student_membership_id, alert_type, status
    FROM attendance_alerts
    WHERE institution_id = ${institutionId}
      AND student_membership_id = ${studentMembershipId}
      AND alert_type = ${ATTENDANCE_ALERT_TYPE}
      AND status = 'open'
    LIMIT 1
  `);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    institutionId: row.institution_id,
    studentMembershipId: row.student_membership_id,
    alertType: row.alert_type,
    status: row.status,
  };
}

/**
 * Re-evaluates one student's risk against the loaded context and applies the
 * resulting transition. Callers MUST be inside a mutation-triggered path —
 * this function is never invoked from a read endpoint.
 */
export async function syncStudentAlertsWithContext(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
  triggerMembershipId: string | null,
  ctx: AlertSyncContext,
): Promise<AlertSyncOutcome> {
  const canTrigger = policyCanTriggerEvaluation(ctx.policy);
  const result: RiskMetricsResult =
    canTrigger && ctx.scope
      ? {
          scope: ctx.scope,
          metrics: await computeStudentRiskMetricsInScope(db, institutionId, studentMembershipId, ctx.scope),
          unavailableReason: null,
        }
      : {
          scope: ctx.scope,
          metrics: null,
          // Never reached by evaluateAttendanceRisk when the policy itself is
          // the blocker (it short-circuits first) — recorded for honesty.
          unavailableReason: canTrigger
            ? "no_current_academic_year"
            : ctx.policy === null
              ? "no_policy"
              : !ctx.policy.enabled
                ? "policy_disabled"
                : "thresholds_unconfigured",
        };

  const evaluation = evaluateAttendanceRisk({
    studentMembershipId,
    policy: ctx.policy,
    result,
    evaluatedAt: ctx.asOf,
  });

  const openAlert = await findOpenAlert(db, institutionId, studentMembershipId);
  const transition = resolveAlertTransition(evaluation, openAlert);

  if (transition.action === "create") {
    const inserted = await db.execute<{ id: string }>(sql`
      INSERT INTO attendance_alerts (
        institution_id, student_membership_id, alert_type, status,
        risk_state_at_trigger, breached_rules,
        attendance_rate_at_trigger, absence_count_at_trigger,
        countable_sessions_at_trigger, calculation_state_at_trigger,
        policy_attendance_rate_threshold, policy_absence_count_threshold,
        academic_year_id, trigger_membership_id
      )
      VALUES (
        ${institutionId}, ${studentMembershipId}, ${ATTENDANCE_ALERT_TYPE}, 'open',
        'at_risk', ${transition.payload.breachedRules}::text[],
        ${transition.payload.attendanceRateAtTrigger}, ${transition.payload.absenceCountAtTrigger},
        ${transition.payload.countableSessionsAtTrigger}, ${transition.payload.calculationStateAtTrigger},
        ${transition.payload.policyAttendanceRateThreshold}, ${transition.payload.policyAbsenceCountThreshold},
        ${transition.payload.academicYearId}, ${triggerMembershipId}
      )
      ON CONFLICT (institution_id, student_membership_id, alert_type) WHERE status = 'open'
      DO NOTHING
      RETURNING id
    `);
    // DO NOTHING + no returned row = a concurrent mutation opened the episode
    // first. The semantic dedupe index guarantees exactly one open alert.
    return {
      studentMembershipId,
      action: inserted[0] ? "create" : "none",
      alertId: inserted[0]?.id ?? null,
      evaluation,
    };
  }

  if (transition.action === "resolve") {
    await db.execute(sql`
      UPDATE attendance_alerts
      SET status = 'resolved',
          resolved_at = now(),
          resolution_reason = ${transition.reason},
          updated_at = now()
      WHERE id = ${transition.alertId}
        AND institution_id = ${institutionId}
        AND status = 'open'
    `);
    return { studentMembershipId, action: "resolve", alertId: transition.alertId, evaluation };
  }

  return { studentMembershipId, action: "none", alertId: null, evaluation };
}

/** Convenience wrapper: loads sync context for a single student. */
export async function syncStudentAlerts(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
  triggerMembershipId: string | null,
  asOf: Date = new Date(),
): Promise<AlertSyncOutcome> {
  const ctx = await loadAlertSyncContext(db, institutionId, asOf);
  return syncStudentAlertsWithContext(db, institutionId, studentMembershipId, triggerMembershipId, ctx);
}

/**
 * Mutation hook used by attendance.service.ts: re-evaluates every student
 * whose attendance actually CHANGED (inserted, updated, or cleared records).
 * Policy and scope are resolved once for the whole batch.
 */
export async function syncForEnrollmentIds(
  db: DbExecutor,
  institutionId: string,
  offeringEnrollmentIds: readonly string[],
  triggerMembershipId: string | null,
  asOf: Date = new Date(),
): Promise<AlertSyncOutcome[]> {
  if (offeringEnrollmentIds.length === 0) return [];

  // Parameterized IN-list (not `= ANY($1::uuid[])`): a JS array bound as one
  // parameter is not reliably serialized as a PostgreSQL array by every
  // executor path, and a malformed literal would abort the caller's mutation.
  const uniqueIds = [...new Set(offeringEnrollmentIds)];
  const studentRows = await db.execute<{ studentMembershipId: string }>(sql`
    SELECT DISTINCT oe.institution_membership_id AS "studentMembershipId"
    FROM offering_enrollments oe
    WHERE oe.institution_id = ${institutionId}
      AND oe.id IN (${sql.join(uniqueIds.map((id) => sql`${id}`), sql`, `)})
  `);

  if (studentRows.length === 0) return [];

  const ctx = await loadAlertSyncContext(db, institutionId, asOf);
  const outcomes: AlertSyncOutcome[] = [];
  for (const row of studentRows) {
    outcomes.push(
      await syncStudentAlertsWithContext(db, institutionId, row.studentMembershipId, triggerMembershipId, ctx),
    );
  }
  return outcomes;
}

// ---------------------------------------------------------------------------
// Read path (pure SELECT — never creates or resolves alerts)
// ---------------------------------------------------------------------------

export type AlertReadScope =
  | { kind: "institution" }
  | { kind: "teacher"; teacherMembershipId: string }
  | { kind: "student"; studentMembershipId: string };

export function encodeAlertCursor(openedAt: Date, id: string): string {
  return Buffer.from(`${openedAt.toISOString()}|${id}`, "utf8").toString("base64url");
}

export function decodeAlertCursor(cursor: string): { openedAt: Date; id: string } | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    const separator = decoded.lastIndexOf("|");
    if (separator <= 0) return null;
    const openedAt = new Date(decoded.slice(0, separator));
    const id = decoded.slice(separator + 1);
    if (Number.isNaN(openedAt.getTime())) return null;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
    return { openedAt, id };
  } catch {
    return null;
  }
}

/**
 * Keyset-paginated alert listing. Scope is ALWAYS server-derived from the
 * caller's role (students: own alerts only; teachers: students enrolled in
 * offerings the teacher is assigned to; admins: institution-wide).
 */
export async function listAttendanceAlerts(
  db: DbExecutor,
  institutionId: string,
  query: ListAttendanceAlertsQuery,
  scope: AlertReadScope,
): Promise<ListAttendanceAlertsResponse> {
  let where = sql`a.institution_id = ${institutionId}`;

  if (query.status !== "all") {
    where = sql`${where} AND a.status = ${query.status}`;
  }

  if (scope.kind === "student") {
    where = sql`${where} AND a.student_membership_id = ${scope.studentMembershipId}`;
  } else if (query.studentId) {
    where = sql`${where} AND a.student_membership_id = ${query.studentId}`;
  }

  if (scope.kind === "teacher") {
    where = sql`${where}
      AND EXISTS (
        SELECT 1
        FROM teaching_assignments ta
        JOIN offering_enrollments oe
          ON oe.subject_offering_id = ta.subject_offering_id
         AND oe.institution_membership_id = a.student_membership_id
         AND oe.status = 'active'
        WHERE ta.institution_id = a.institution_id
          AND ta.institution_membership_id = ${scope.teacherMembershipId}
      )`;
  }

  let cursorBound: { openedAt: Date; id: string } | null = null;
  if (query.cursor) {
    cursorBound = decodeAlertCursor(query.cursor);
    if (!cursorBound) {
      throw new InvalidAlertCursorError();
    }
    where = sql`${where}
      AND (
        a.opened_at < ${cursorBound.openedAt}
        OR (a.opened_at = ${cursorBound.openedAt} AND a.id < ${cursorBound.id})
      )`;
  }

  const rows = await db.execute<{
    id: string;
    studentMembershipId: string;
    studentDisplayName: string | null;
    alertType: AttendanceAlertType;
    status: "open" | "resolved";
    riskStateAtTrigger: "at_risk";
    breachedRules: RiskRuleId[];
    attendanceRateAtTrigger: string | number | null;
    absenceCountAtTrigger: number;
    countableSessionsAtTrigger: number;
    calculationStateAtTrigger: "VALID" | "INCOMPLETE_DATA";
    policyAttendanceRateThreshold: string | number | null;
    policyAbsenceCountThreshold: number | null;
    academicYearId: string;
    triggerMembershipId: string | null;
    openedAt: Date;
    resolvedAt: Date | null;
    resolutionReason: "risk_cleared" | "risk_not_evaluable" | null;
  }>(sql`
    SELECT
      a.id,
      a.student_membership_id AS "studentMembershipId",
      au.display_name AS "studentDisplayName",
      a.alert_type AS "alertType",
      a.status,
      a.risk_state_at_trigger AS "riskStateAtTrigger",
      a.breached_rules AS "breachedRules",
      a.attendance_rate_at_trigger AS "attendanceRateAtTrigger",
      a.absence_count_at_trigger AS "absenceCountAtTrigger",
      a.countable_sessions_at_trigger AS "countableSessionsAtTrigger",
      a.calculation_state_at_trigger AS "calculationStateAtTrigger",
      a.policy_attendance_rate_threshold AS "policyAttendanceRateThreshold",
      a.policy_absence_count_threshold AS "policyAbsenceCountThreshold",
      a.academic_year_id AS "academicYearId",
      a.trigger_membership_id AS "triggerMembershipId",
      a.opened_at AS "openedAt",
      a.resolved_at AS "resolvedAt",
      a.resolution_reason AS "resolutionReason"
    FROM attendance_alerts a
    LEFT JOIN institution_memberships im
      ON im.institution_id = a.institution_id
     AND im.id = a.student_membership_id
    LEFT JOIN application_users au ON au.id = im.user_id
    WHERE ${where}
    ORDER BY a.opened_at DESC, a.id DESC
    LIMIT ${query.limit + 1}
  `);

  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const last = page[page.length - 1];

  const toNumber = (value: string | number | null): number | null =>
    value === null || value === undefined ? null : Number(value);

  const items: AttendanceAlertDto[] = page.map((row) => ({
    id: row.id,
    studentMembershipId: row.studentMembershipId,
    studentDisplayName: row.studentDisplayName,
    alertType: row.alertType,
    status: row.status,
    riskStateAtTrigger: row.riskStateAtTrigger,
    breachedRules: row.breachedRules,
    attendanceRateAtTrigger: toNumber(row.attendanceRateAtTrigger),
    absenceCountAtTrigger: Number(row.absenceCountAtTrigger),
    countableSessionsAtTrigger: Number(row.countableSessionsAtTrigger),
    calculationStateAtTrigger: row.calculationStateAtTrigger,
    policyAttendanceRateThreshold: toNumber(row.policyAttendanceRateThreshold),
    policyAbsenceCountThreshold:
      row.policyAbsenceCountThreshold === null ? null : Number(row.policyAbsenceCountThreshold),
    academicYearId: row.academicYearId,
    triggerMembershipId: row.triggerMembershipId,
    openedAt: row.openedAt instanceof Date ? row.openedAt.toISOString() : String(row.openedAt),
    resolvedAt: row.resolvedAt
      ? row.resolvedAt instanceof Date
        ? row.resolvedAt.toISOString()
        : String(row.resolvedAt)
      : null,
    resolutionReason: row.resolutionReason,
  }));

  return {
    items,
    nextCursor: hasMore && last ? encodeAlertCursor(last.openedAt, last.id) : null,
  };
}

/** Thrown when a pagination cursor cannot be decoded — mapped to 400. */
export class InvalidAlertCursorError extends Error {
  override readonly name = "InvalidAlertCursorError";
  constructor() {
    super("Invalid alert pagination cursor");
  }
}
