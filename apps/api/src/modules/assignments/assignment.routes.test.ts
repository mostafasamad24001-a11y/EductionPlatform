import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
const management = vi.hoisted(() => ({ discovery: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), patch: vi.fn(), remove: vi.fn() }));
const student = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));
const submission = vi.hoisted(() => ({ put: vi.fn(), roster: vi.fn() }));
const permission = vi.hoisted(() => vi.fn((_key: string) => vi.fn(async () => undefined)));
vi.mock("./assignment-management.service.js", () => ({ assignmentManagementService: management }));
vi.mock("./assignment-student.service.js", () => ({ assignmentStudentService: student }));
vi.mock("./assignment-submission.service.js", () => ({ assignmentSubmissionService: submission }));
vi.mock("../../authorization/require-identity.js", () => ({ requireIdentity: vi.fn(async () => undefined) }));
vi.mock("../../authorization/require-tenant.js", () => ({ requireTenant: vi.fn(async (request: Record<string, unknown>) => { request.tenant = { institution: { id: "11111111-1111-4111-8111-111111111111" }, membership: { id: "22222222-2222-4222-8222-222222222222" } }; }) }));
vi.mock("../../authorization/require-authorization.js", () => ({ requireAuthorization: vi.fn(async (request: Record<string, unknown>) => { request.authorization = { permissions: new Set(["assignments.read", "assignments.submit", "assignments.manage"]) }; }) }));
vi.mock("../../authorization/require-permission.js", () => ({ requirePermission: permission }));
const { assignmentRoutes } = await import("./assignment.routes.js");

const id = "33333333-3333-4333-8333-333333333333"; const now = "2026-09-01T00:00:00.000Z";
const offering = { id, subject: { id, name: "Math", code: null }, cohort: { id, name: "A" }, term: { id, name: "T" }, academicYear: { id, name: "Y" } };
const manager = { assignment: { id, subjectOffering: offering, title: "Work", instructions: null, status: "draft" as const,
  opensAt: null, dueAt: null, closesAt: null, availability: "draft" as const,
  createdBy: { membershipId: id, displayName: null, avatarUrl: null }, updatedBy: { membershipId: id, displayName: null, avatarUrl: null }, createdAt: now, updatedAt: now }, institutionTimezone: "UTC" };
async function app() { const instance = Fastify({ logger: false }); instance.setErrorHandler((error, _req, reply) => reply.status(error instanceof ZodError ? 400 : 500).send()); await instance.register(assignmentRoutes); await instance.ready(); return instance; }
afterEach(() => vi.clearAllMocks());

describe("assignment HTTP contracts", () => {
  it("registers only existing assignment permissions", async () => {
    const instance = await app(); expect(new Set(permission.mock.calls.map(([key]) => key))).toEqual(new Set(["assignments.read", "assignments.submit", "assignments.manage"])); await instance.close();
  });
  it("strictly parses student list defaults without management calls", async () => {
    student.list.mockResolvedValueOnce({ assignments: [], institutionTimezone: "UTC", limit: 50, offset: 0, hasMore: false }); const instance = await app();
    expect((await instance.inject({ method: "GET", url: "/api/v1/me/assignments" })).statusCode).toBe(200);
    expect(student.list).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", { status: "published", limit: 50, offset: 0 });
    expect(management.list).not.toHaveBeenCalled(); expect((await instance.inject({ method: "GET", url: "/api/v1/me/assignments?unknown=x" })).statusCode).toBe(400); await instance.close();
  });
  it("creates a strict draft assignment and forbids server-owned fields", async () => {
    management.create.mockResolvedValueOnce(manager); const instance = await app();
    expect((await instance.inject({ method: "POST", url: "/api/v1/assignments", payload: { subjectOfferingId: id, title: " Work " } })).statusCode).toBe(201);
    expect((await instance.inject({ method: "POST", url: "/api/v1/assignments", payload: { subjectOfferingId: id, title: "Work", status: "published" } })).statusCode).toBe(400); await instance.close();
  });
  it("uses one HTTP 200 submission contract for first write and rejects arbitrary student IDs", async () => {
    submission.put.mockResolvedValueOnce({ submission: { id, textContent: "Answer", submittedAt: now, createdAt: now, updatedAt: now, isLate: false } }); const instance = await app();
    expect((await instance.inject({ method: "PUT", url: `/api/v1/me/assignments/${id}/submission`, payload: { textContent: " Answer " } })).statusCode).toBe(200);
    expect((await instance.inject({ method: "PUT", url: `/api/v1/me/assignments/${id}/submission`, payload: { textContent: "Answer", offeringEnrollmentId: id } })).statusCode).toBe(400); await instance.close();
  });
});
