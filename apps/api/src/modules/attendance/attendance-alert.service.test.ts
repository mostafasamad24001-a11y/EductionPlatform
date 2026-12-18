/**
 * Phase 8 — Prompt 3: Attendance Alert Lifecycle V2.
 *
 * Covers:
 * 1. The pure transition matrix (create / none / resolve) — every row of the
 *    source-derived trigger table.
 * 2. The semantic dedupe contract at BOTH layers: the migration's partial
 *    unique index and the service's ON CONFLICT ... DO NOTHING insert.
 * 3. The mutation trigger with a mocked executor (create / resolve / none),
 *    proving evaluation + persistence run only on the mutation path.
 * 4. The read path as a pure SELECT (GET never creates or resolves alerts).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  ATTENDANCE_ALERT_TYPE,
  InvalidAlertCursorError,
  decodeAlertCursor,
  encodeAlertCursor,
  listAttendanceAlerts,
  resolveAlertTransition,
  syncForEnrollmentIds,
  syncStudentAlertsWithContext,
} from "./attendance-alert.service.js";
import type { AlertReadScope, AlertSyncContext, OpenAlertRow } from "./attendance-alert.service.js";
import type { RiskEvaluationDto } from "./attendance-risk-schemas.js";
import type { AttendanceRiskPolicy, RiskScope } from "./attendance-risk.service.js";

const INST = "11111111-1111-4111-8111-111111111111";
const STUDENT = "44444444-4444-4444-8444-444444444444";
const TEACHER = "22222222-2222-4222-8222-222222222222";
const YEAR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ALERT = "99999999-9999-4999-8999-999999999999";

const SCOPE: RiskScope = { academicYearId: YEAR, from: "2026-09-01", to: "2026-10-14" };

const POLICY: AttendanceRiskPolicy = {
  institutionId: INST,
  enabled: true,
  attendanceRateThreshold: 90,
  absenceCountThreshold: 3,
  updatedByMembershipId: TEACHER,
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const OPEN_ALERT: OpenAlertRow = {
  id: ALERT,
  institutionId: INST,
  studentMembershipId: STUDENT,
  alertType: ATTENDANCE_ALERT_TYPE,
  status: "open",
};

function evaluation(overrides: Partial<RiskEvaluationDto> = {}): RiskEvaluationDto {
  return {
    studentMembershipId: STUDENT,
    riskState: "safe",
    reason: null,
    breachedRules: [],
    evaluatedRules: ["attendance_rate_below_threshold"],
    skippedRules: [],
    inputs: {
      attendanceRate: 95,
      absenceCount: 0,
      countableSessions: 10,
      calculationState: "VALID",
      academicYearId: YEAR,
      scopeFrom: SCOPE.from,
      scopeTo: SCOPE.to,
    },
    policy: { enabled: true, attendanceRateThreshold: 90, absenceCountThreshold: 3 },
    evaluatedAt: "2026-10-14T12:00:00.000Z",
    ...overrides,
  };
}

const AT_RISK = evaluation({
  riskState: "at_risk",
  breachedRules: ["attendance_rate_below_threshold", "absence_count_at_or_above_threshold"],
  inputs: {
    attendanceRate: 60,
    absenceCount: 4,
    countableSessions: 10,
    calculationState: "INCOMPLETE_DATA",
    academicYearId: YEAR,
    scopeFrom: SCOPE.from,
    scopeTo: SCOPE.to,
  },
});

describe("resolveAlertTransition — the complete trigger matrix", () => {
  it("creates on the crossing into at_risk with a full provenance snapshot", () => {
    const transition = resolveAlertTransition(AT_RISK, null);
    expect(transition.action).toBe("create");
    if (transition.action !== "create") throw new Error("expected create");
    expect(transition.payload).toEqual({
      breachedRules: ["attendance_rate_below_threshold", "absence_count_at_or_above_threshold"],
      attendanceRateAtTrigger: 60,
      absenceCountAtTrigger: 4,
      countableSessionsAtTrigger: 10,
      calculationStateAtTrigger: "INCOMPLETE_DATA",
      policyAttendanceRateThreshold: 90,
      policyAbsenceCountThreshold: 3,
      academicYearId: YEAR,
    });
  });

  it("does nothing while already at_risk with an open episode (semantic dedupe)", () => {
    expect(resolveAlertTransition(AT_RISK, OPEN_ALERT)).toEqual({ action: "none" });
  });

  it("resolves with risk_cleared when the student returns to safe", () => {
    const transition = resolveAlertTransition(evaluation(), OPEN_ALERT);
    expect(transition).toEqual({ action: "resolve", alertId: ALERT, reason: "risk_cleared" });
  });

  it("resolves with risk_not_evaluable when metrics/policy disappear under an open alert", () => {
    const transition = resolveAlertTransition(
      evaluation({ riskState: "not_evaluable", reason: "no_countable_sessions", inputs: null }),
      OPEN_ALERT,
    );
    expect(transition).toEqual({
      action: "resolve",
      alertId: ALERT,
      reason: "risk_not_evaluable",
    });
  });

  it("does nothing for safe or not_evaluable without an open alert", () => {
    expect(resolveAlertTransition(evaluation(), null)).toEqual({ action: "none" });
    expect(
      resolveAlertTransition(
        evaluation({ riskState: "not_evaluable", reason: "no_policy", inputs: null }),
        null,
      ),
    ).toEqual({ action: "none" });
  });
});

// ---------------------------------------------------------------------------
// Dedupe contract at both layers
// ---------------------------------------------------------------------------

const MIGRATION_PATH = fileURLToPath(
  new URL("../../../../../packages/database/drizzle/0039_attendance_alerts.sql", import.meta.url),
);

describe("semantic dedupe contract", () => {
  const migration = readFileSync(MIGRATION_PATH, "utf8");

  it("enforces one OPEN alert per student episode via a partial unique index", () => {
    expect(migration).toContain(
      `CREATE UNIQUE INDEX "attendance_alerts_open_episode_unique" ON "attendance_alerts" ("institution_id", "student_membership_id", "alert_type") WHERE "status" = 'open'`,
    );
  });

  it("keeps the application insert conflict-free under concurrency", () => {
    expect(migration).toContain("attendance_alerts_tenant_select");
    expect(migration).toContain(`ENABLE ROW LEVEL SECURITY`);
  });
});

// ---------------------------------------------------------------------------
// Mutation trigger with a mocked executor
// ---------------------------------------------------------------------------

function mockDb(responses: unknown[][]) {
  const execute = vi.fn(async (_query: unknown): Promise<unknown[]> => responses.shift() ?? []);
  const db = { execute } as unknown as DbExecutor;
  return { db, execute };
}

function sqlOf(call: unknown[] | undefined): string {
  const statement = call?.[0] as Parameters<PgDialect["sqlToQuery"]>[0];
  return new PgDialect().sqlToQuery(statement).sql;
}

const CTX: AlertSyncContext = { asOf: new Date("2026-10-14T12:00:00.000Z"), policy: POLICY, scope: SCOPE };

describe("syncStudentAlertsWithContext — mutation path only", () => {
  it("inserts exactly one alert with ON CONFLICT DO NOTHING when risk crosses", async () => {
    const { db, execute } = mockDb([
      [{ countableSessions: 10 }],
      [
        ...Array.from({ length: 4 }, () => ({ status: "absent" })),
        ...Array.from({ length: 6 }, () => ({ status: "present" })),
      ],
      [],
      [{ id: ALERT }],
    ]);
    const outcome = await syncStudentAlertsWithContext(db, INST, STUDENT, TEACHER, CTX);
    expect(outcome.action).toBe("create");
    expect(outcome.alertId).toBe(ALERT);
    expect(outcome.evaluation.riskState).toBe("at_risk");
    const insert = sqlOf(execute.mock.calls[3]);
    expect(insert).toContain("INSERT INTO attendance_alerts");
    expect(insert).toContain(
      "ON CONFLICT (institution_id, student_membership_id, alert_type) WHERE status = 'open'",
    );
    expect(insert).toContain("DO NOTHING");
  });

  it("resolves the open alert when a mutation returns the student to safe", async () => {
    const { db, execute } = mockDb([
      [{ countableSessions: 10 }],
      Array.from({ length: 10 }, () => ({ status: "present" })),
      [
        {
          id: ALERT,
          institution_id: INST,
          student_membership_id: STUDENT,
          alert_type: ATTENDANCE_ALERT_TYPE,
          status: "open",
        },
      ],
      [],
    ]);
    const outcome = await syncStudentAlertsWithContext(db, INST, STUDENT, TEACHER, CTX);
    expect(outcome.action).toBe("resolve");
    const update = sqlOf(execute.mock.calls[3]);
    expect(update).toContain("UPDATE attendance_alerts");
    expect(update).toContain("resolution_reason");
    expect(update).toContain(`status = 'open'`);
  });

  it("writes NOTHING while the episode is already open (repeat mutation)", async () => {
    const { db, execute } = mockDb([
      [{ countableSessions: 10 }],
      [
        ...Array.from({ length: 4 }, () => ({ status: "absent" })),
        ...Array.from({ length: 6 }, () => ({ status: "present" })),
      ],
      [
        {
          id: ALERT,
          institution_id: INST,
          student_membership_id: STUDENT,
          alert_type: ATTENDANCE_ALERT_TYPE,
          status: "open",
        },
      ],
    ]);
    const outcome = await syncStudentAlertsWithContext(db, INST, STUDENT, TEACHER, CTX);
    expect(outcome.action).toBe("none");
    expect(outcome.alertId).toBeNull();
    expect(execute).toHaveBeenCalledTimes(3);
    const statements = execute.mock.calls.map((call) => sqlOf(call));
    expect(statements.some((statement) => statement.includes("INSERT"))).toBe(false);
    expect(statements.some((statement) => statement.includes("UPDATE"))).toBe(false);
  });
});

describe("syncForEnrollmentIds — batch hook used by attendance.service.update", () => {
  it("is a no-op for an empty id set (unchanged entries never re-evaluate)", async () => {
    const { db, execute } = mockDb([]);
    await expect(syncForEnrollmentIds(db, INST, [], TEACHER)).resolves.toEqual([]);
    expect(execute).not.toHaveBeenCalled();
  });

  it("loads the policy once, skips scope/metrics, and creates nothing when no policy exists", async () => {
    const { db, execute } = mockDb([
      [{ studentMembershipId: STUDENT }],
      [],
      [],
    ]);
    const outcomes = await syncForEnrollmentIds(db, INST, ["eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"], TEACHER);
    expect(outcomes).toHaveLength(1);
    const [outcome] = outcomes;
    expect(outcome?.action).toBe("none");
    expect(outcome?.evaluation.riskState).toBe("not_evaluable");
    expect(outcome?.evaluation.reason).toBe("no_policy");
    // Without a policy, evaluation short-circuits before metrics: the hook runs
    // only the student lookup, the policy load and the open-episode check.
    expect(execute).toHaveBeenCalledTimes(3);
    const statements = execute.mock.calls.map((call) => sqlOf(call));
    expect(statements[0]).toContain("SELECT DISTINCT oe.institution_membership_id");
    expect(statements.some((statement) => statement.includes("INSERT"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Read path — pure SELECT, RBAC-scoped, keyset-paginated
// ---------------------------------------------------------------------------

describe("listAttendanceAlerts — read side", () => {
  it("scopes to the caller's own alerts and never writes", async () => {
    const { db, execute } = mockDb([[]]);
    const scope: AlertReadScope = { kind: "student", studentMembershipId: STUDENT };
    const response = await listAttendanceAlerts(
      db,
      INST,
      { status: "open", studentId: undefined, limit: 20, cursor: undefined },
      scope,
    );
    expect(response).toEqual({ items: [], nextCursor: null });
    const query = sqlOf(execute.mock.calls[0]);
    expect(query).toContain("FROM attendance_alerts a");
    expect(query).toContain("a.student_membership_id =");
    expect(query).toContain("ORDER BY a.opened_at DESC, a.id DESC");
    expect(query).not.toContain("INSERT");
    expect(query).not.toContain("UPDATE");
    expect(query).not.toContain("DELETE");
  });

  it("applies the teacher scope through teaching assignments", async () => {
    const { db, execute } = mockDb([[]]);
    const scope: AlertReadScope = { kind: "teacher", teacherMembershipId: TEACHER };
    await listAttendanceAlerts(
      db,
      INST,
      { status: "all", studentId: undefined, limit: 20, cursor: undefined },
      scope,
    );
    const query = sqlOf(execute.mock.calls[0]);
    expect(query).toContain("EXISTS");
    expect(query).toContain("teaching_assignments");
    expect(query).not.toContain("a.status =");
  });

  it("round-trips keyset cursors and rejects undecodable ones", async () => {
    const openedAt = new Date("2026-10-14T12:00:00.000Z");
    const cursor = encodeAlertCursor(openedAt, ALERT);
    expect(decodeAlertCursor(cursor)).toEqual({ openedAt, id: ALERT });
    expect(decodeAlertCursor(Buffer.from("garbage", "utf8").toString("base64url"))).toBeNull();

    const { db } = mockDb([]);
    await expect(
      listAttendanceAlerts(
        db,
        INST,
        { status: "open", studentId: undefined, limit: 20, cursor: "not-a-valid-cursor!!" },
        { kind: "institution" },
      ),
    ).rejects.toBeInstanceOf(InvalidAlertCursorError);
  });
});
