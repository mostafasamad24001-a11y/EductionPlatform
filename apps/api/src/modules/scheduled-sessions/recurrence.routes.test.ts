import Fastify from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

vi.mock("../../authorization/require-identity.js", () => ({ requireIdentity: vi.fn(async () => undefined) }));
vi.mock("../../authorization/require-tenant.js", () => ({ requireTenant: vi.fn(async (request: { tenant?: unknown }) => { request.tenant = { institution: { id: "11111111-1111-4111-8111-111111111111" }, membership: { id: "22222222-2222-4222-8222-222222222222" } }; }) }));
vi.mock("../../authorization/require-authorization.js", () => ({ requireAuthorization: vi.fn(async (request: { authorization?: unknown }) => { request.authorization = { permissions: new Set(["timetable.manage"]), roles: ["admin"] }; }) }));
vi.mock("../../authorization/require-permission.js", () => ({ requirePermission: () => vi.fn(async () => undefined) }));
const service = { list: vi.fn(), detail: vi.fn(), preview: vi.fn(), create: vi.fn() };
vi.mock("./recurrence.service.js", () => ({ recurrenceService: service }));
const { recurrenceRoutes } = await import("./recurrence.routes.js");

const institutionId = "11111111-1111-4111-8111-111111111111";
const offeringId = "22222222-2222-4222-8222-222222222222";
const ruleId = "33333333-3333-4333-8333-333333333333";
const rule = { id: ruleId, subjectOfferingId: offeringId, subject: { id: "44444444-4444-4444-8444-444444444444", code: null, name: "Math" }, cohort: { id: "55555555-5555-4555-8555-555555555555", name: "A" }, term: { id: "66666666-6666-4666-8666-666666666666", name: "T1" }, academicYear: { id: "77777777-7777-4777-8777-777777777777", name: "2026" }, roomId: null, room: null, sessionTypeId: null, sessionType: null, frequency: "weekly", intervalWeeks: 1, weekdays: [1], startsOn: "2026-09-07", termination: { type: "occurrenceCount", occurrenceCount: 1 }, startTime: "09:00", endTime: "10:00", location: null, notes: null, generatedOccurrenceCount: 1, createdAt: "2026-08-30T00:00:00.000Z", generatedAt: "2026-08-30T00:00:00.000Z", teachers: [], occurrences: [] };
const definition = { subjectOfferingId: offeringId, frequency: "weekly", intervalWeeks: 1, weekdays: [1], startsOn: "2026-09-07", termination: { type: "occurrenceCount", occurrenceCount: 1 }, startTime: "09:00", endTime: "10:00", teacherMembershipIds: [] };

describe("recurrence HTTP contracts", () => {
  const app = Fastify();
  beforeAll(async () => {
    app.addHook("preHandler", async (request) => { (request as unknown as { tenant: unknown }).tenant = { institution: { id: institutionId } }; });
    app.setErrorHandler((error, _request, reply) => reply.status(error instanceof ZodError ? 400 : 500).send());
    await app.register(recurrenceRoutes); await app.ready();
  });
  afterAll(async () => app.close());

  it("uses strict default list pagination and rejects unknown keys", async () => {
    service.list.mockResolvedValueOnce({ recurrenceRules: [], hasMore: false });
    expect((await app.inject({ method: "GET", url: "/api/v1/scheduled-session-recurrence-rules" })).statusCode).toBe(200);
    expect(service.list).toHaveBeenCalledWith(institutionId, 50, 0);
    expect((await app.inject({ method: "GET", url: "/api/v1/scheduled-session-recurrence-rules?q=x" })).statusCode).toBe(400);
  });
  it("returns every preview occurrence with HTTP 200 even when conflicted", async () => {
    service.preview.mockResolvedValueOnce({ occurrenceCount: 1, canGenerate: false, occurrences: [{ date: "2026-09-07", conflicts: ["cohort"] }] });
    const response = await app.inject({ method: "POST", url: "/api/v1/scheduled-session-recurrence-rules/preview", payload: definition });
    expect(response.statusCode).toBe(200); expect(response.json().data.occurrences).toHaveLength(1);
  });
  it("distinguishes new 201 from replay 200", async () => {
    service.create.mockResolvedValueOnce({ recurrenceRule: rule, scheduledSessionIds: [ruleId], generatedOccurrenceCount: 1, idempotentReplay: false });
    const payload = { ...definition, idempotencyKey: "88888888-8888-4888-8888-888888888888" };
    expect((await app.inject({ method: "POST", url: "/api/v1/scheduled-session-recurrence-rules", payload })).statusCode).toBe(201);
    service.create.mockResolvedValueOnce({ recurrenceRule: rule, scheduledSessionIds: [], generatedOccurrenceCount: 1, idempotentReplay: true });
    expect((await app.inject({ method: "POST", url: "/api/v1/scheduled-session-recurrence-rules", payload })).statusCode).toBe(200);
  });
  it("returns privacy-minimal detail without idempotency or session IDs", async () => {
    service.detail.mockResolvedValueOnce(rule);
    const response = await app.inject({ method: "GET", url: `/api/v1/scheduled-session-recurrence-rules/${ruleId}` });
    expect(response.statusCode).toBe(200); expect(response.body).not.toContain("idempotencyKey"); expect(response.body).not.toContain("scheduledSessionIds");
  });
});
