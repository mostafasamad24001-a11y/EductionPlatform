import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const service = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("./session-type.service.js", () => ({ sessionTypeService: service }));
vi.mock("../../authorization/require-identity.js", () => ({ requireIdentity: vi.fn(async () => undefined) }));
vi.mock("../../authorization/require-tenant.js", () => ({ requireTenant: vi.fn(async (request: { tenant?: unknown }) => { request.tenant = { institution: { id: "11111111-1111-4111-8111-111111111111" }, membership: { id: "22222222-2222-4222-8222-222222222222" } }; }) }));
vi.mock("../../authorization/require-authorization.js", () => ({ requireAuthorization: vi.fn(async (request: { authorization?: unknown }) => { request.authorization = { permissions: new Set(["timetable.manage"]), roles: ["admin"] }; }) }));
vi.mock("../../authorization/require-permission.js", () => ({ requirePermission: vi.fn(() => vi.fn(async () => undefined)) }));
const { sessionTypeRoutes } = await import("./session-type.routes.js");

const value = { id: "22222222-2222-4222-8222-222222222222", institutionId: "11111111-1111-4111-8111-111111111111", name: "Lecture", code: "LEC", status: "active" as const, createdAt: new Date("2026-08-31T00:00:00.000Z"), updatedAt: new Date("2026-08-31T00:00:00.000Z") };
async function app() { const instance = Fastify({ logger: false }); instance.setErrorHandler((error, _request, reply) => reply.status(error instanceof ZodError ? 400 : 500).send({ message: error instanceof Error ? error.message : "Unknown error" })); await instance.register(sessionTypeRoutes); await instance.ready(); return instance; }
afterEach(() => vi.clearAllMocks());

describe("session type HTTP contracts", () => {
  it("uses defaults and returns privacy-minimal list data", async () => {
    service.list.mockResolvedValueOnce({ sessionTypes: [value], hasMore: false }); const instance = await app();
    const response = await instance.inject({ method: "GET", url: "/api/v1/session-types" });
    expect(response.statusCode).toBe(200); expect(service.list).toHaveBeenCalledWith(value.institutionId, { limit: 50, offset: 0 });
    expect(response.json().data.sessionTypes[0]).not.toHaveProperty("institutionId"); await instance.close();
  });
  it("normalizes query and rejects unknown or invalid values", async () => {
    service.list.mockResolvedValueOnce({ sessionTypes: [], hasMore: false }); const instance = await app();
    expect((await instance.inject({ method: "GET", url: "/api/v1/session-types?q=%20lec%20&status=archived&limit=1&offset=2" })).statusCode).toBe(200);
    expect(service.list).toHaveBeenCalledWith(value.institutionId, { q: "lec", status: "archived", limit: 1, offset: 2 });
    for (const query of ["?unknown=x", "?limit=0", "?limit=101", "?offset=-1", "?status=invalid"]) expect((await instance.inject({ method: "GET", url: `/api/v1/session-types${query}` })).statusCode).toBe(400);
    await instance.close();
  });
  it("creates, gets, archives, and reactivates without a DELETE route", async () => {
    service.create.mockResolvedValueOnce(value); service.get.mockResolvedValueOnce(value); service.update.mockResolvedValue(value); const instance = await app();
    expect((await instance.inject({ method: "POST", url: "/api/v1/session-types", payload: { name: " Lecture ", code: "" } })).statusCode).toBe(201);
    expect(service.create).toHaveBeenCalledWith(value.institutionId, { name: "Lecture", code: null }, expect.objectContaining({ institutionId: value.institutionId, actorMembershipId: "22222222-2222-4222-8222-222222222222" }));
    expect((await instance.inject({ method: "GET", url: `/api/v1/session-types/${value.id}` })).statusCode).toBe(200);
    expect((await instance.inject({ method: "PATCH", url: `/api/v1/session-types/${value.id}`, payload: { status: "archived" } })).statusCode).toBe(200);
    expect((await instance.inject({ method: "PATCH", url: `/api/v1/session-types/${value.id}`, payload: { status: "active" } })).statusCode).toBe(200);
    expect((await instance.inject({ method: "DELETE", url: `/api/v1/session-types/${value.id}` })).statusCode).toBe(404);
    await instance.close();
  });
  it("rejects unknown create fields and empty PATCH", async () => {
    const instance = await app();
    expect((await instance.inject({ method: "POST", url: "/api/v1/session-types", payload: { name: "Lecture", status: "archived" } })).statusCode).toBe(400);
    expect((await instance.inject({ method: "PATCH", url: `/api/v1/session-types/${value.id}`, payload: {} })).statusCode).toBe(400);
    await instance.close();
  });
});
