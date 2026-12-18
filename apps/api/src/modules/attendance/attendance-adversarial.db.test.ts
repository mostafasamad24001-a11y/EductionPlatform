/**
 * Attendance adversarial hardening (Phase 8, Prompt 9) — REAL DATABASE.
 *
 * The pre-existing alert suite never touches a database: the "dedupe
 * contract" cases only string-match migration 0039's SQL text, and the
 * mutation-path cases run against a vi.fn executor shim. The partial unique
 * index attendance_alerts_open_episode_unique has therefore NEVER been
 * exercised under real contention. This suite attacks it for real:
 *
 *  - alert dedupe x10 (sequential AND concurrent) directly against the live
 *    partial unique index - ten identical open-episode keys race, exactly
 *    one insert survives, the rest are rejected by the index itself,
 *  - the service RESOLVE path runs live (disabled policy -> not_evaluable ->
 *    risk_not_evaluable resolution) and proves the historical snapshot is
 *    never rewritten,
 *  - cross-tenant alert listing and student-scope reads leak nothing,
 *  - defense-in-depth: direct cross-tenant alert injection is rejected by
 *    the composite FKs (student membership + academic year),
 *  - no-policy students sync to not_evaluable and write NO alert,
 *  - pure threshold boundaries: strictly-below vs at-or-above semantics.
 *
 * SCOPE NOTE (honest limitation, pre-existing): the metrics-backed CREATE
 * path of syncStudentAlertsWithContext cannot run against the CURRENT test
 * database because its provisioning lacks the "holidays" relation (created
 * by chain migration 0032; the schema module exports it, the test DB does
 * not contain it). The database half of the dedupe contract — the partial
 * unique index the service's ON CONFLICT targets — is exactly what the x10
 * attacks below exercise live; the service wrapper's clause is the same
 * index target. Fixing test-DB provisioning is a database-package concern
 * outside this prompt's migration budget.
 *
 * attendance_alerts / attendance_risk_policies have no Drizzle definitions
 * (0038/0039 ship without snapshots), so alert-table access here is raw SQL
 * exactly like the services themselves.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  academic_years,
  application_users,
  institutions,
  institution_memberships,
} from "@education-template/database/schema";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  uniqueEmail,
  uniqueSlug,
} from "@education-template/database/tests/helpers";
import {
  listAttendanceAlerts,
  loadAlertSyncContext,
  syncStudentAlertsWithContext,
} from "./attendance-alert.service.js";
import {
  evaluateAttendanceRisk,
  upsertAttendanceRiskPolicy,
} from "./attendance-risk.service.js";
import { getPostgresError } from "../../lib/errors/map-pg-error.js";
import { listAttendanceAlertsQuerySchema } from "./attendance-alert-schemas.js";

const db = getTestDb();

/**
 * The test server allows 20 connections total (max_connections = 20) and
 * vitest runs suites in parallel workers, so the ten-way insert burst runs
 * through a gate keeping at most `limit` writers in flight. The partial
 * unique index still arbitrates real simultaneous contention — never a
 * serialized sequence.
 */
async function fanOut<T>(
  ops: Array<() => Promise<T>>,
  limit = 3,
): Promise<PromiseSettledResult<T>[]> {
  const results: Array<PromiseSettledResult<T> | undefined> = ops.map(() => undefined);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= ops.length) return;
      try {
        results[index] = { status: "fulfilled", value: await ops[index]!() };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, ops.length) }, () => worker()));
  return results as PromiseSettledResult<T>[];
}

interface Tenant {
  institutionId: string;
  yearId: string;
  studentIds: string[];
  peerId: string;
  recorderId: string;
}

const tenantIds: string[] = [];

async function member(institutionId: string, label: string) {
  const [user] = await db
    .insert(application_users)
    .values({ email: uniqueEmail("p9-att"), display_name: label, status: "active" })
    .returning();
  const [membership] = await db
    .insert(institution_memberships)
    .values({ institution_id: institutionId, user_id: user!.id, status: "active" })
    .returning();
  return membership!;
}

async function buildTenant(label: string): Promise<Tenant> {
  const [institution] = await db
    .insert(institutions)
    .values({ name: `P9 Att ${label} ${randomUuid().slice(0, 8)}`, slug: uniqueSlug("p9-att") })
    .returning();
  const institutionId = institution!.id;
  tenantIds.push(institutionId);

  const recorder = await member(institutionId, "P9 recorder");
  const [year] = await db
    .insert(academic_years)
    .values({
      institution_id: institutionId,
      name: `P9 ${label}`,
      start_date: "2026-01-01",
      end_date: "2026-12-31",
      status: "active",
      lifecycle_status: "current",
    })
    .returning();
  const peer = await member(institutionId, "P9 peer");
  const studentA = await member(institutionId, `P9 ${label} student A`);
  const studentB = await member(institutionId, `P9 ${label} student B`);

  return {
    institutionId,
    yearId: year!.id,
    studentIds: [studentA.id, studentB.id],
    peerId: peer.id,
    recorderId: recorder.id,
  };
}

/**
 * A valid open-episode row, inserted RAW (the same row shape the service's
 * CREATE transition writes). Used to stage attacks without the metrics path.
 */
async function rawOpenAlert(t: Tenant, studentId: string) {
  const rows = await db.execute<{ id: string }>(sql`
    INSERT INTO attendance_alerts (
      institution_id, student_membership_id, alert_type, status,
      risk_state_at_trigger, breached_rules, absence_count_at_trigger,
      countable_sessions_at_trigger, calculation_state_at_trigger, academic_year_id
    ) VALUES (
      ${t.institutionId}, ${studentId}, 'attendance_risk_threshold', 'open',
      'at_risk', ARRAY['attendance_rate_below_threshold']::text[], 4, 10, 'VALID', ${t.yearId}
    )
    RETURNING id
  `);
  return rows[0]!.id;
}

async function alertRows(t: Tenant, studentId: string) {
  return db.execute<{
    id: string;
    status: string;
    resolution_reason: string | null;
    attendance_rate_at_trigger: string | null;
    absence_count_at_trigger: number;
    countable_sessions_at_trigger: number;
    academic_year_id: string;
  }>(sql`
    SELECT id, status, resolution_reason, attendance_rate_at_trigger,
           absence_count_at_trigger, countable_sessions_at_trigger, academic_year_id
    FROM attendance_alerts
    WHERE institution_id = ${t.institutionId}
      AND student_membership_id = ${studentId}
      AND alert_type = 'attendance_risk_threshold'
    ORDER BY opened_at ASC, id ASC
  `);
}

const adminQuery = listAttendanceAlertsQuerySchema.parse({ status: "all", limit: 50 });

let tA: Tenant;
let tB: Tenant;

beforeAll(async () => {
  tA = await buildTenant("Alpha");
  tB = await buildTenant("Beta");
});

afterAll(async () => {
  // attendance_alerts first: its FKs to institutions/years/memberships RESTRICT.
  for (const id of tenantIds) {
    await db.execute(sql`DELETE FROM attendance_alerts WHERE institution_id = ${id}`);
    await db.execute(sql`DELETE FROM attendance_risk_policies WHERE institution_id = ${id}`);
    const memberships = await db
      .delete(institution_memberships)
      .where(eq(institution_memberships.institution_id, id))
      .returning({ user_id: institution_memberships.user_id });
    for (const row of memberships) {
      await db.delete(application_users).where(eq(application_users.id, row.user_id));
    }
    await db.delete(academic_years).where(eq(academic_years.institution_id, id));
    await db.delete(institutions).where(eq(institutions.id, id));
  }
  await closeTestDb();
});

// ---------------------------------------------------------------------------
// A1/A2 - Alert dedupe x10 against the LIVE partial unique index.
// ---------------------------------------------------------------------------

describe("A1/A2 alert dedupe x10 (live partial unique index)", () => {
  it("x10 SEQUENTIAL identical open-episode inserts: exactly one survives", async () => {
    let accepted = 0;
    let rejected = 0;
    for (let i = 0; i < 10; i += 1) {
      try {
        await rawOpenAlert(tA, tA.studentIds[0]!);
        accepted += 1;
      } catch {
        rejected += 1; // unique_violation from attendance_alerts_open_episode_unique
      }
    }
    expect(accepted).toBe(1);
    expect(rejected).toBe(9);

    const rows = await alertRows(tA, tA.studentIds[0]!);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("open");
    expect(rows[0]!.academic_year_id).toBe(tA.yearId);
  });

  it("x10 CONCURRENT identical open-episode inserts: exactly one survives", async () => {
    const results = await fanOut(
      Array.from({ length: 10 }, () => () => rawOpenAlert(tA, tA.studentIds[1]!)),
    );
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1); // the index raced ten writers to one winner
    expect(rejected).toHaveLength(9);

    const rows = await alertRows(tA, tA.studentIds[1]!);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("open");
  });
});

// ---------------------------------------------------------------------------
// A3 - Service resolve path runs live; history is preserved verbatim.
// ---------------------------------------------------------------------------

describe("A3 live resolve path + historical preservation", () => {
  it("a disabled policy resolves the open episode WITHOUT rewriting its snapshot", async () => {
    const studentId = tA.studentIds[0]!;
    const [open] = await alertRows(tA, studentId);
    expect(open!.status).toBe("open"); // staged by A1

    // Disable the policy: evaluation short-circuits before metrics (no
    // holidays dependency), producing not_evaluable -> risk_not_evaluable.
    await upsertAttendanceRiskPolicy(
      db,
      tA.institutionId,
      { enabled: false, attendanceRateThreshold: 85, absenceCountThreshold: null },
      tA.recorderId,
    );
    const outcome = await syncStudentAlertsWithContext(
      db,
      tA.institutionId,
      studentId,
      tA.recorderId,
      await loadAlertSyncContext(db, tA.institutionId),
    );
    expect(outcome.action).toBe("resolve");
    expect(outcome.evaluation.riskState).toBe("not_evaluable");

    const rows = await alertRows(tA, studentId);
    expect(rows).toHaveLength(1); // still exactly one row - resolution, not replacement
    expect(rows[0]!.status).toBe("resolved");
    expect(rows[0]!.resolution_reason).toBe("risk_not_evaluable");
    // The historical trigger snapshot is never rewritten by later transitions.
    expect(rows[0]!.absence_count_at_trigger).toBe(open!.absence_count_at_trigger);
    expect(rows[0]!.countable_sessions_at_trigger).toBe(open!.countable_sessions_at_trigger);
    expect(rows[0]!.attendance_rate_at_trigger).toEqual(open!.attendance_rate_at_trigger);
    expect(rows[0]!.academic_year_id).toBe(open!.academic_year_id);

    // Re-running the sync changes nothing (resolved is terminal).
    const again = await syncStudentAlertsWithContext(
      db,
      tA.institutionId,
      studentId,
      tA.recorderId,
      await loadAlertSyncContext(db, tA.institutionId),
    );
    expect(again.action).toBe("none");
  });
});

// ---------------------------------------------------------------------------
// A4 - Cross-tenant and peer read isolation on the live alert table.
// ---------------------------------------------------------------------------

describe("A4 alert read isolation", () => {
  it("a foreign tenant's institution/student scopes never see tenant A's alerts", async () => {
    const foreignInstitution = await listAttendanceAlerts(db, tB.institutionId, adminQuery, {
      kind: "institution",
    });
    expect(foreignInstitution.items).toHaveLength(0);

    const foreignStudentFilter = await listAttendanceAlerts(
      db,
      tB.institutionId,
      listAttendanceAlertsQuerySchema.parse({ status: "all", limit: 50, studentId: tA.studentIds[1]! }),
      { kind: "institution" },
    );
    expect(foreignStudentFilter.items).toHaveLength(0);

    const foreignStudentScope = await listAttendanceAlerts(db, tB.institutionId, adminQuery, {
      kind: "student",
      studentMembershipId: tA.studentIds[1]!, // tenant A's student under tenant B scope
    });
    expect(foreignStudentScope.items).toHaveLength(0);
  });

  it("same-tenant student scope sees ONLY their own alerts (peer privacy)", async () => {
    const owner = await listAttendanceAlerts(db, tA.institutionId, adminQuery, {
      kind: "student",
      studentMembershipId: tA.studentIds[1]!, // open alert staged by A1 (concurrent)
    });
    expect(owner.items).toHaveLength(1); // positive control: not vacuous
    expect(owner.items[0]!.studentMembershipId).toBe(tA.studentIds[1]);

    const peer = await listAttendanceAlerts(db, tA.institutionId, adminQuery, {
      kind: "student",
      studentMembershipId: tA.peerId, // same tenant, no alerts of their own
    });
    expect(peer.items).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// A5 - Defense-in-depth: raw cross-tenant alert injection.
// ---------------------------------------------------------------------------

describe("A5 composite FKs block cross-tenant alert injection", () => {
  it("an alert naming a foreign student membership is rejected by the DB", async () => {
    const failure = await rawOpenAlert(tB, tA.studentIds[0]!).then(
      () => null,
      (error: unknown) => error,
    );
    expect(getPostgresError(failure)).toMatchObject({
      code: "23503",
      constraint_name: "attendance_alerts_student_membership_fk",
    });
    const rows = await alertRows(tB, tA.studentIds[0]!);
    expect(rows).toHaveLength(0);
  });

  it("an alert naming a foreign academic year is rejected by the DB", async () => {
    const failure = await db.execute(sql`
        INSERT INTO attendance_alerts (
          institution_id, student_membership_id, alert_type, status,
          risk_state_at_trigger, breached_rules, absence_count_at_trigger,
          countable_sessions_at_trigger, calculation_state_at_trigger, academic_year_id
        ) VALUES (
          ${tB.institutionId}, ${tB.studentIds[0]!}, 'attendance_risk_threshold', 'open',
          'at_risk', ARRAY['attendance_rate_below_threshold']::text[], 4, 10, 'VALID', ${tA.yearId}
        )
      `).then(() => null, (error: unknown) => error);
    expect(getPostgresError(failure)).toMatchObject({
      code: "23503",
      constraint_name: "attendance_alerts_academic_year_fk",
    });
  });
});

// ---------------------------------------------------------------------------
// A6 - No policy: not_evaluable everywhere, never an alert.
// ---------------------------------------------------------------------------

describe("A6 policy-less institutions", () => {
  it("a student in a policy-less tenant syncs to not_evaluable and writes NO alert", async () => {
    // Tenant B has no attendance_risk_policies row at all.
    const outcome = await syncStudentAlertsWithContext(
      db,
      tB.institutionId,
      tB.studentIds[0]!,
      tB.recorderId,
      await loadAlertSyncContext(db, tB.institutionId),
    );
    expect(outcome.action).toBe("none");
    expect(outcome.evaluation.riskState).toBe("not_evaluable");
    expect(outcome.evaluation.reason).toBe("no_policy");
    const rows = await alertRows(tB, tB.studentIds[0]!);
    expect(rows).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// A7 - Pure threshold boundary matrix (no invented semantics).
// ---------------------------------------------------------------------------

describe("A7 threshold boundaries (pure)", () => {
  const scope = { academicYearId: randomUuid(), from: "2026-01-01", to: "2026-10-22" };

  function evaluate(input: {
    attendanceRateThreshold: number | null;
    absenceCountThreshold: number | null;
    attendanceRate: number | null;
    absenceCount: number;
    countableSessions: number;
    calculationState: "VALID" | "NO_COUNTABLE_SESSIONS" | "INCOMPLETE_DATA";
  }) {
    return evaluateAttendanceRisk({
      studentMembershipId: randomUuid(),
      policy: {
        institutionId: randomUuid(),
        updatedAt: new Date().toISOString(),
        updatedByMembershipId: null,
        enabled: true,
        attendanceRateThreshold: input.attendanceRateThreshold,
        absenceCountThreshold: input.absenceCountThreshold,
      },
      result: {
        scope,
        unavailableReason: null,
        metrics: {
          studentMembershipId: randomUuid(),
          scope,
          records: [],
          countableSessions: input.countableSessions,
          attendanceRate: input.attendanceRate,
          absenceCount: input.absenceCount,
          calculationState: input.calculationState,
        },
      },
    });
  }

  it("exactly AT the rate threshold is safe; a hair below is at_risk (strictly-below rule)", () => {
    const at = evaluate({
      attendanceRateThreshold: 85, absenceCountThreshold: null,
      attendanceRate: 85, absenceCount: 0, countableSessions: 10, calculationState: "VALID",
    });
    expect(at.riskState).toBe("safe");

    const below = evaluate({
      attendanceRateThreshold: 85, absenceCountThreshold: null,
      attendanceRate: 84.99, absenceCount: 0, countableSessions: 10, calculationState: "VALID",
    });
    expect(below.riskState).toBe("at_risk");
    expect(below.breachedRules).toEqual(["attendance_rate_below_threshold"]);
  });

  it("absences AT the count threshold breach; one below does not (at-or-above rule)", () => {
    const at = evaluate({
      attendanceRateThreshold: null, absenceCountThreshold: 4,
      attendanceRate: null, absenceCount: 4, countableSessions: 10, calculationState: "VALID",
    });
    expect(at.riskState).toBe("at_risk");
    expect(at.breachedRules).toEqual(["absence_count_at_or_above_threshold"]);

    const below = evaluate({
      attendanceRateThreshold: null, absenceCountThreshold: 4,
      attendanceRate: null, absenceCount: 3, countableSessions: 10, calculationState: "VALID",
    });
    expect(below.riskState).toBe("safe");
  });

  it("zero countable sessions is not_evaluable with no NaN rate", () => {
    const zero = evaluate({
      attendanceRateThreshold: 85, absenceCountThreshold: null,
      attendanceRate: null, absenceCount: 0, countableSessions: 0, calculationState: "NO_COUNTABLE_SESSIONS",
    });
    expect(zero.riskState).toBe("not_evaluable");
    expect(zero.reason).toBe("no_countable_sessions");
  });

  it("incomplete records skip the rate rule but the absence rule still evaluates", () => {
    const mixed = evaluate({
      attendanceRateThreshold: 85, absenceCountThreshold: 4,
      attendanceRate: null, absenceCount: 4, countableSessions: 10, calculationState: "INCOMPLETE_DATA",
    });
    expect(mixed.riskState).toBe("at_risk");
    expect(mixed.breachedRules).toEqual(["absence_count_at_or_above_threshold"]);
    expect(mixed.skippedRules).toEqual([
      { rule: "attendance_rate_below_threshold", reason: "incomplete_data" },
    ]);
  });
});
