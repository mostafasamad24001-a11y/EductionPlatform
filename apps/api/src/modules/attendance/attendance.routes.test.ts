import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const service = vi.hoisted(() => ({ roster: vi.fn(), update: vi.fn(), ownHistory: vi.fn() }));
const permission = vi.hoisted(() => vi.fn((_key: string) => vi.fn(async () => undefined)));
const authState = vi.hoisted(() => ({ roles: ["teacher"] as string[] }));
const risk = vi.hoisted(() => ({
  resolveAttendanceRiskPolicy: vi.fn(),
  upsertAttendanceRiskPolicy: vi.fn(),
  evaluateStudentRisk: vi.fn(),
  computeStudentRiskMetricsInScope: vi.fn(),
  evaluateAttendanceRisk: vi.fn(),
  listOfferingStudents: vi.fn(),
  resolveCurrentRiskScope: vi.fn(),
}));
const alerts = vi.hoisted(() => ({ listAttendanceAlerts: vi.fn() }));
vi.mock("./attendance.service.js", () => ({ attendanceService: service }));
vi.mock("./attendance-risk.service.js", () => risk);
vi.mock("./attendance-alert.service.js", () => ({
  ...alerts,
  InvalidAlertCursorError: class InvalidAlertCursorError extends Error {},
}));
vi.mock("../../lib/db/database.js", () => ({ getDb: vi.fn(() => ({})) }));
vi.mock("../../authorization/require-identity.js", () => ({ requireIdentity: vi.fn(async () => undefined) }));
vi.mock("../../authorization/require-tenant.js", () => ({ requireTenant: vi.fn(async (request: Record<string, unknown>) => {
  request.tenant = { institution: { id: "11111111-1111-4111-8111-111111111111" },
    membership: { id: "22222222-2222-4222-8222-222222222222" } };
}) }));
vi.mock("../../authorization/require-authorization.js", () => ({ requireAuthorization: vi.fn(async (request: Record<string, unknown>) => {
  request.authorization = { permissions: new Set(["attendance.read", "attendance.record", "institutions.manage"]),
    roles: [...authState.roles] };
}) }));
vi.mock("../../authorization/require-permission.js", () => ({ requirePermission: permission }));
const { attendanceRoutes } = await import("./attendance.routes.js");

const INSTITUTION = "11111111-1111-4111-8111-111111111111";
const MEMBERSHIP = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const enrollmentId = "44444444-4444-4444-8444-444444444444";
const roster = { session: { id: sessionId, date: "2026-09-01", startTime: "09:00", endTime: "10:00",
  status: "scheduled" as const, subject: { id: enrollmentId, name: "Math", code: null },
  cohort: { id: enrollmentId, name: "A" }, sessionType: null }, entries: [], limit: 50, offset: 0,
  hasMore: false, canWrite: true };

const evaluationDto = {
  studentMembershipId: MEMBERSHIP,
  riskState: "safe",
  reason: null,
  breachedRules: [],
  evaluatedRules: ["attendance_rate_below_threshold"],
  skippedRules: [],
  inputs: { attendanceRate: 95, absenceCount: 0, countableSessions: 10, calculationState: "VALID",
    academicYearId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", scopeFrom: "2026-09-01", scopeTo: "2026-10-14" },
  policy: { enabled: true, attendanceRateThreshold: 90, absenceCountThreshold: 3 },
  evaluatedAt: "2026-10-14T12:00:00.000Z",
};

async function app() {
  const instance = Fastify({ logger: false });
  instance.setErrorHandler((error, _request, reply) =>
    reply.status(error instanceof ZodError ? 400 : ((error as { statusCode?: number }).statusCode ?? 500)).send());
  await instance.register(attendanceRoutes); await instance.ready(); return instance;
}

afterEach(() => { vi.clearAllMocks(); authState.roles = ["teacher"]; });

describe("attendance HTTP contracts", () => {
  it("registers exact read/record/manage permissions in route order", async () => {
    const instance = await app();
    expect(permission.mock.calls.map(([key]) => key)).toEqual([
      "attendance.record", "attendance.record", "attendance.read", // V1
      "attendance.read", "attendance.read", "attendance.read", // Prompt 1 summaries
      "institutions.manage", "institutions.manage", // Prompt 2 policy
      "attendance.read", "attendance.read", // Prompt 2 risk + roster
      "attendance.read", // Prompt 3 alerts (read side)
    ]);
    await instance.close();
  });

  it("returns the roster with default pagination and resource-scoped policy", async () => {
    service.roster.mockResolvedValueOnce(roster); const instance = await app();
    const response = await instance.inject({ method: "GET", url: `/api/v1/scheduled-sessions/${sessionId}/attendance` });
    expect(response.statusCode).toBe(200);
    expect(service.roster).toHaveBeenCalledWith(INSTITUTION, sessionId,
      { callerMembershipId: MEMBERSHIP, broad: false }, { limit: 50, offset: 0 });
    expect(response.json().data).toEqual(roster); await instance.close();
  });

  it("strictly validates and forwards atomic PATCH entries", async () => {
    service.update.mockResolvedValueOnce({ changed: [{ offeringEnrollmentId: enrollmentId, status: "late" }],
      clearedOfferingEnrollmentIds: [], unchangedOfferingEnrollmentIds: [] });
    const instance = await app();
    const response = await instance.inject({ method: "PATCH", url: `/api/v1/scheduled-sessions/${sessionId}/attendance`,
      payload: { entries: [{ offeringEnrollmentId: enrollmentId, status: "late" }] } });
    expect(response.statusCode).toBe(200); expect(service.update).toHaveBeenCalledTimes(1);
    const rejected = await instance.inject({ method: "PATCH", url: `/api/v1/scheduled-sessions/${sessionId}/attendance`,
      payload: { entries: [{ offeringEnrollmentId: enrollmentId, status: "late", note: "forbidden" }] } });
    expect(rejected.statusCode).toBe(400); expect(service.update).toHaveBeenCalledTimes(1); await instance.close();
  });

  it("returns only caller-owned history with strict filters", async () => {
    service.ownHistory.mockResolvedValueOnce({ attendance: [], limit: 10, offset: 2, hasMore: false });
    const instance = await app();
    const response = await instance.inject({ method: "GET", url: "/api/v1/me/attendance?status=excused&limit=10&offset=2" });
    expect(response.statusCode).toBe(200);
    expect(service.ownHistory).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, { status: "excused", limit: 10, offset: 2 });
    await instance.close();
  });
});

describe("attendance risk policy HTTP contracts", () => {
  it("returns null when the institution has no policy row (never invented defaults)", async () => {
    risk.resolveAttendanceRiskPolicy.mockResolvedValueOnce(null);
    const instance = await app();
    const response = await instance.inject({ method: "GET", url: "/api/v1/attendance/risk-policy" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true, data: null });
    await instance.close();
  });

  it("rejects out-of-bounds thresholds and forwards valid upserts", async () => {
    const policy = { institutionId: INSTITUTION, enabled: true, attendanceRateThreshold: 90,
      absenceCountThreshold: 3, updatedByMembershipId: MEMBERSHIP, updatedAt: "2026-09-01T00:00:00.000Z" };
    risk.upsertAttendanceRiskPolicy.mockResolvedValueOnce(policy);
    const instance = await app();
    const rejected = await instance.inject({ method: "PUT", url: "/api/v1/attendance/risk-policy",
      payload: { enabled: true, attendanceRateThreshold: 0, absenceCountThreshold: 3 } });
    expect(rejected.statusCode).toBe(400);
    expect(risk.upsertAttendanceRiskPolicy).not.toHaveBeenCalled();
    const response = await instance.inject({ method: "PUT", url: "/api/v1/attendance/risk-policy",
      payload: { enabled: true, attendanceRateThreshold: 90, absenceCountThreshold: 3 } });
    expect(response.statusCode).toBe(200);
    expect(risk.upsertAttendanceRiskPolicy).toHaveBeenCalledWith(expect.anything(), INSTITUTION,
      { enabled: true, attendanceRateThreshold: 90, absenceCountThreshold: 3 }, MEMBERSHIP);
    expect(response.json().data).toEqual(policy);
    await instance.close();
  });
});

describe("attendance risk evaluation HTTP contracts (read only)", () => {
  it("evaluates a student's own risk without persisting anything", async () => {
    authState.roles = ["student"];
    risk.evaluateStudentRisk.mockResolvedValueOnce(evaluationDto);
    const instance = await app();
    const response = await instance.inject({ method: "GET", url: "/api/v1/attendance/risk" });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual(evaluationDto);
    expect(risk.evaluateStudentRisk).toHaveBeenCalledWith(expect.anything(), INSTITUTION, MEMBERSHIP);
    expect(service.update).not.toHaveBeenCalled();
    await instance.close();
  });

  it("denies a student reading another student's risk", async () => {
    authState.roles = ["student"];
    const instance = await app();
    const response = await instance.inject({ method: "GET",
      url: "/api/v1/attendance/risk?studentId=55555555-5555-4555-8555-555555555555" });
    expect(response.statusCode).toBe(403);
    expect(risk.evaluateStudentRisk).not.toHaveBeenCalled();
    await instance.close();
  });
});

describe("attendance alerts HTTP contracts (read side only)", () => {
  it("scopes the alerts list to the calling student and never mutates", async () => {
    authState.roles = ["student"];
    alerts.listAttendanceAlerts.mockResolvedValueOnce({ items: [], nextCursor: null });
    const instance = await app();
    const response = await instance.inject({ method: "GET", url: "/api/v1/attendance/alerts" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true, data: { items: [], nextCursor: null } });
    expect(alerts.listAttendanceAlerts).toHaveBeenCalledWith(
      expect.anything(), INSTITUTION,
      expect.objectContaining({ status: "open", limit: 20 }),
      { kind: "student", studentMembershipId: MEMBERSHIP },
    );
    expect(service.update).not.toHaveBeenCalled();
    await instance.close();
  });

  it("rejects an undecodable cursor with 400", async () => {
    const instance = await app();
    const { InvalidAlertCursorError } = await import("./attendance-alert.service.js");
    alerts.listAttendanceAlerts.mockRejectedValueOnce(new InvalidAlertCursorError());
    const response = await instance.inject({ method: "GET", url: "/api/v1/attendance/alerts?cursor=YWJj" });
    expect(response.statusCode).toBe(400);
    await instance.close();
  });
});
