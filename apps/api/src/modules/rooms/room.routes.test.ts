import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const service = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("./room.service.js", () => ({ roomService: service }));
vi.mock("../../authorization/require-identity.js", () => ({ requireIdentity: vi.fn(async () => undefined) }));
vi.mock("../../authorization/require-tenant.js", () => ({ requireTenant: vi.fn(async (request: { tenant?: unknown }) => {
  request.tenant = { institution: { id: "11111111-1111-4111-8111-111111111111" }, membership: { id: "22222222-2222-4222-8222-222222222222" } };
}) }));
vi.mock("../../authorization/require-authorization.js", () => ({ requireAuthorization: vi.fn(async (request: { authorization?: unknown }) => { request.authorization = { permissions: new Set(["timetable.manage"]), roles: ["admin"] }; }) }));
vi.mock("../../authorization/require-permission.js", () => ({ requirePermission: vi.fn(() => vi.fn(async () => undefined)) }));
const { roomRoutes } = await import("./room.routes.js");

const room = {
  id: "22222222-2222-4222-8222-222222222222", institutionId: "11111111-1111-4111-8111-111111111111",
  name: "Lab A", code: "LA", building: null, floor: "2", status: "active" as const,
  createdAt: new Date("2026-08-31T00:00:00.000Z"), updatedAt: new Date("2026-08-31T00:00:00.000Z"),
};

async function app() {
  const instance = Fastify({ logger: false });
  instance.setErrorHandler((error, _request, reply) => reply.status(error instanceof ZodError ? 400 : 500).send());
  await instance.register(roomRoutes); await instance.ready(); return instance;
}

afterEach(() => vi.clearAllMocks());

describe("room HTTP contracts", () => {
  it("uses default pagination and returns the privacy-minimal list shape", async () => {
    service.list.mockResolvedValueOnce({ rooms: [room], hasMore: false }); const instance = await app();
    const response = await instance.inject({ method: "GET", url: "/api/v1/rooms" });
    expect(response.statusCode).toBe(200); expect(service.list).toHaveBeenCalledWith(room.institutionId, { limit: 50, offset: 0 });
    expect(response.json().data).toMatchObject({ rooms: [{ id: room.id, name: "Lab A" }], limit: 50, offset: 0, hasMore: false });
    expect(response.json().data.rooms[0]).not.toHaveProperty("institutionId"); await instance.close();
  });

  it("passes normalized search, status, limit, and offset", async () => {
    service.list.mockResolvedValueOnce({ rooms: [], hasMore: true }); const instance = await app();
    const response = await instance.inject({ method: "GET", url: "/api/v1/rooms?q=%20lab%20&status=archived&limit=1&offset=2" });
    expect(response.statusCode).toBe(200); expect(service.list).toHaveBeenCalledWith(room.institutionId,
      { q: "lab", status: "archived", limit: 1, offset: 2 }); await instance.close();
  });

  it.each(["?unknown=x", "?limit=0", "?limit=101", "?offset=-1", "?status=inactive"])("strictly rejects %s", async (query) => {
    const instance = await app(); const response = await instance.inject({ method: "GET", url: `/api/v1/rooms${query}` });
    expect(response.statusCode).toBe(400); expect(service.list).not.toHaveBeenCalled(); await instance.close();
  });

  it("creates a room and returns 201", async () => {
    service.create.mockResolvedValueOnce(room); const instance = await app();
    const response = await instance.inject({ method: "POST", url: "/api/v1/rooms", payload: { name: " Lab A ", code: "LA" } });
    expect(response.statusCode).toBe(201); expect(service.create).toHaveBeenCalledWith(room.institutionId, { name: "Lab A", code: "LA" }, expect.objectContaining({ institutionId: room.institutionId, actorMembershipId: "22222222-2222-4222-8222-222222222222" }));
    await instance.close();
  });

  it("rejects unknown create fields", async () => {
    const instance = await app(); const response = await instance.inject({ method: "POST", url: "/api/v1/rooms", payload: { name: "Lab", secret: true } });
    expect(response.statusCode).toBe(400); expect(service.create).not.toHaveBeenCalled(); await instance.close();
  });

  it("gets and patches a tenant-scoped room", async () => {
    service.get.mockResolvedValueOnce(room); service.update.mockResolvedValueOnce({ ...room, status: "archived" }); const instance = await app();
    expect((await instance.inject({ method: "GET", url: `/api/v1/rooms/${room.id}` })).statusCode).toBe(200);
    const response = await instance.inject({ method: "PATCH", url: `/api/v1/rooms/${room.id}`, payload: { status: "archived" } });
    expect(response.statusCode).toBe(200); expect(service.update).toHaveBeenCalledWith(room.institutionId, room.id, { status: "archived" }, expect.objectContaining({ institutionId: room.institutionId, actorMembershipId: "22222222-2222-4222-8222-222222222222" }));
    await instance.close();
  });

  it("rejects an empty PATCH", async () => {
    const instance = await app(); const response = await instance.inject({ method: "PATCH", url: `/api/v1/rooms/${room.id}`, payload: {} });
    expect(response.statusCode).toBe(400); expect(service.update).not.toHaveBeenCalled(); await instance.close();
  });
});
