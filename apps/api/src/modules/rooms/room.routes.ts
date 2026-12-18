import type { FastifyInstance } from "fastify";
import { createRoomRequestSchema, listRoomsQuerySchema, roomIdParamsSchema, roomListResponseSchema, roomResponseSchema, updateRoomRequestSchema } from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { roomService } from "./room.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

function response(room: Awaited<ReturnType<typeof roomService.get>>) {
  return { id: room.id, name: room.name, code: room.code, building: room.building, floor: room.floor,
    status: room.status, createdAt: room.createdAt.toISOString(), updatedAt: room.updatedAt.toISOString() };
}
const guard = [requireIdentity, requireTenant, requireAuthorization, requirePermission("timetable.manage")];

export async function roomRoutes(app: FastifyInstance) {
  app.get("/api/v1/rooms", { preHandler: guard }, async (request, reply) => {
    const query = listRoomsQuerySchema.parse(request.query);
    const result = await roomService.list(request.tenant.institution.id, query);
    const data = { rooms: result.rooms.map(response), limit: query.limit, offset: query.offset, hasMore: result.hasMore };
    roomListResponseSchema.parse(data);
    return reply.status(200).send({ success: true, data });
  });
  app.get("/api/v1/rooms/:id", { preHandler: guard }, async (request, reply) => {
    const { id } = roomIdParamsSchema.parse(request.params);
    const data = response(await roomService.get(request.tenant.institution.id, id)); roomResponseSchema.parse(data);
    return reply.status(200).send({ success: true, data });
  });
  app.post("/api/v1/rooms", { preHandler: guard }, async (request, reply) => {
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = response(await roomService.create(request.tenant.institution.id, createRoomRequestSchema.parse(request.body), actor));
    roomResponseSchema.parse(data); return reply.status(201).send({ success: true, data });
  });
  app.patch("/api/v1/rooms/:id", { preHandler: guard }, async (request, reply) => {
    const { id } = roomIdParamsSchema.parse(request.params);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = response(await roomService.update(request.tenant.institution.id, id, updateRoomRequestSchema.parse(request.body), actor));
    roomResponseSchema.parse(data); return reply.status(200).send({ success: true, data });
  });
}
