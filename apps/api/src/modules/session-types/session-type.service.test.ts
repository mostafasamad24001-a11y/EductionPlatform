import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionTypeNotFoundError } from "./session-type-errors.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

const actor = createTestActor({ institutionId: "inst-001", actorMembershipId: "membership-001" });


const repository = vi.hoisted(() => ({ list: vi.fn(), find: vi.fn(), findForShare: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("./session-type.repository.js", () => ({ sessionTypeRepository: repository }));
vi.mock("../../lib/db/database.js", () => {
  const makeExecutor = () => ({
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
      }),
    }),
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
    orderBy: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
  });
  const executor = makeExecutor();
  return {
    getDb: vi.fn(() => ({
      ...executor,
      transaction: vi.fn(async (cb) => cb(makeExecutor())),
    })),
    closeDb: vi.fn(async () => undefined),
  };
});
const { sessionTypeService, requireActiveSessionType, requireActiveSessionTypeLocked } = await import("./session-type.service.js");

const value = { id: "22222222-2222-4222-8222-222222222222", institutionId: "11111111-1111-4111-8111-111111111111", name: "Lecture", code: null, status: "active", createdAt: new Date(0), updatedAt: new Date(0) };
afterEach(() => vi.clearAllMocks());

describe("session type service", () => {
  it("uses limit+1 results to compute hasMore", async () => {
    repository.list.mockResolvedValueOnce([value, { ...value, id: "33333333-3333-4333-8333-333333333333" }]);
    await expect(sessionTypeService.list(value.institutionId, { limit: 1, offset: 0 })).resolves.toEqual({ sessionTypes: [value], hasMore: true });
  });
  it("anti-enumerates missing and cross-tenant IDs", async () => {
    repository.find.mockResolvedValueOnce(null);
    await expect(sessionTypeService.get(value.institutionId, value.id)).rejects.toMatchObject({ code: "SESSION_TYPE_NOT_FOUND", statusCode: 404 });
  });
  it("returns a semantic no-op without UPDATE or updatedAt change", async () => {
    repository.find.mockResolvedValueOnce(value);
    await expect(sessionTypeService.update(value.institutionId, value.id, { code: null }, actor)).resolves.toBe(value);
    expect(repository.update).not.toHaveBeenCalled();
  });
  it("maps authoritative name uniqueness", async () => {
    repository.create.mockRejectedValueOnce({ code: "23505", constraint_name: "session_types_name_ci_unique" });
    await expect(sessionTypeService.create(value.institutionId, { name: "Lecture" }, actor)).rejects.toMatchObject({ code: "SESSION_TYPE_NAME_DUPLICATE" });
  });
  it("requires active ordinary and shared-lock values", async () => {
    repository.find.mockResolvedValueOnce({ ...value, status: "archived" });
    await expect(requireActiveSessionType({} as never, value.institutionId, value.id)).rejects.toMatchObject({ code: "SESSION_TYPE_ARCHIVED" });
    repository.findForShare.mockResolvedValueOnce(null);
    await expect(requireActiveSessionTypeLocked({} as never, value.institutionId, value.id)).rejects.toBeInstanceOf(SessionTypeNotFoundError);
  });
});
