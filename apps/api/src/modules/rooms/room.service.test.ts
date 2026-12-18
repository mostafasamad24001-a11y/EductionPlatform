import { afterEach, describe, expect, it, vi } from "vitest";
import { RoomNotFoundError } from "./room-errors.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

const actor = createTestActor({ institutionId: "inst-001", actorMembershipId: "membership-001" });


const repository = vi.hoisted(() => ({ list: vi.fn(), find: vi.fn(), findForShare: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("./room.repository.js", () => ({ roomRepository: repository }));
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
const { roomService, requireActiveRoom, requireActiveRoomLocked } = await import("./room.service.js");

const room = { id: "22222222-2222-4222-8222-222222222222", institutionId: "11111111-1111-4111-8111-111111111111",
  name: "Lab", code: null, building: null, floor: null, status: "active", createdAt: new Date(0), updatedAt: new Date(0) };
afterEach(() => vi.clearAllMocks());

describe("room service", () => {
  it("uses limit+1 results to compute hasMore", async () => {
    repository.list.mockResolvedValueOnce([room, { ...room, id: "33333333-3333-4333-8333-333333333333" }]);
    await expect(roomService.list(room.institutionId, { limit: 1, offset: 0 })).resolves.toEqual({ rooms: [room], hasMore: true });
  });
  it("anti-enumerates missing and cross-tenant room IDs as ROOM_NOT_FOUND", async () => {
    repository.find.mockResolvedValueOnce(null);
    await expect(roomService.get(room.institutionId, room.id)).rejects.toMatchObject({ code: "ROOM_NOT_FOUND", statusCode: 404 });
  });
  it("returns the existing row for a semantic no-op PATCH without updating", async () => {
    repository.find.mockResolvedValueOnce(room);
    await expect(roomService.update(room.institutionId, room.id, { code: null }, actor)).resolves.toBe(room);
    expect(repository.update).not.toHaveBeenCalled();
  });
  it("updates changed fields", async () => {
    repository.find.mockResolvedValueOnce(room); repository.update.mockResolvedValueOnce({ ...room, name: "New" });
    await expect(roomService.update(room.institutionId, room.id, { name: "New" }, actor)).resolves.toMatchObject({ name: "New" });
  });
  it("maps room name uniqueness without exposing PostgreSQL details", async () => {
    repository.create.mockRejectedValueOnce({ code: "23505", constraint_name: "rooms_name_ci_unique" });
    await expect(roomService.create(room.institutionId, { name: "Lab" }, actor)).rejects.toMatchObject({ code: "ROOM_NAME_DUPLICATE", statusCode: 409 });
  });
  it("requires an active room for ordinary and shared-lock validation", async () => {
    repository.find.mockResolvedValueOnce({ ...room, status: "archived" });
    await expect(requireActiveRoom({} as never, room.institutionId, room.id)).rejects.toMatchObject({ code: "ROOM_ARCHIVED" });
    repository.findForShare.mockResolvedValueOnce(null);
    await expect(requireActiveRoomLocked({} as never, room.institutionId, room.id)).rejects.toBeInstanceOf(RoomNotFoundError);
  });
});
