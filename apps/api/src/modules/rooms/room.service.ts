import type { CreateRoomRequest, ListRoomsQuery, UpdateRoomRequest } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { AppError } from "../../lib/errors/app-errors.js";
import { RoomArchivedError, RoomNotFoundError } from "./room-errors.js";
import { mapRoomPgError } from "./room-pg-error.js";
import { roomRepository } from "./room.repository.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { roomMetadata } from "../audit-logs/audit-log.metadata.js";

export async function requireActiveRoomLocked(db: DbExecutor, institutionId: string, id: string) {
  const room = await roomRepository.findForShare(db, institutionId, id);
  if (!room) throw new RoomNotFoundError();
  if (room.status !== "active") throw new RoomArchivedError();
  return room;
}
export async function requireActiveRoom(db: DbExecutor, institutionId: string, id: string) {
  const room = await roomRepository.find(db, institutionId, id);
  if (!room) throw new RoomNotFoundError();
  if (room.status !== "active") throw new RoomArchivedError();
  return room;
}

export const roomService = {
  async list(institutionId: string, query: ListRoomsQuery) {
    const rows = await roomRepository.list(getDb(), institutionId, query);
    return { rooms: rows.slice(0, query.limit), hasMore: rows.length > query.limit };
  },
  async get(institutionId: string, id: string) {
    const room = await roomRepository.find(getDb(), institutionId, id);
    if (!room) throw new RoomNotFoundError();
    return room;
  },
  async create(institutionId: string, input: CreateRoomRequest, actor: ActorContext) {
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const room = await roomRepository.create(tx, { institution_id: institutionId, name: input.name,
          code: input.code ?? null, building: input.building ?? null, floor: input.floor ?? null, status: "active" });
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "room.create",
            targetEntity: "room",
            targetEntityId: room.id,
            targetLabel: room.name,
            metadata: roomMetadata(room.name),
          });
        }
        return room;
      });
    } catch (error) { if (error instanceof AppError) throw error; return mapRoomPgError(error); }
  },
  async update(institutionId: string, id: string, input: UpdateRoomRequest, actor: ActorContext) {
    const current = await this.get(institutionId, id);
    const changed = (["name", "code", "building", "floor", "status"] as const)
      .some((key) => key in input && current[key] !== input[key]);
    if (!changed) return current;
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const updated = await roomRepository.update(tx, institutionId, id, input);
        if (!updated) throw new RoomNotFoundError();
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "room.update",
            targetEntity: "room",
            targetEntityId: id,
            targetLabel: updated.name,
            metadata: roomMetadata(updated.name),
          });
        }
        return updated;
      });
    } catch (error) { if (error instanceof AppError) throw error; return mapRoomPgError(error); }
  },
};

