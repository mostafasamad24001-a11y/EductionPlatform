import type { FastifyInstance } from "fastify";
import {
  createSessionTypeRequestSchema,
  listSessionTypesQuerySchema,
  sessionTypeIdParamsSchema,
  sessionTypeListResponseSchema,
  sessionTypeResponseSchema,
  updateSessionTypeRequestSchema,
} from "@education-template/shared";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { sessionTypeService } from "./session-type.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

type SessionTypeValue = Awaited<ReturnType<typeof sessionTypeService.get>>;
function response(value: SessionTypeValue) {
  return {
    id: value.id,
    name: value.name,
    code: value.code,
    status: value.status,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString(),
  };
}

const guard = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("timetable.manage"),
];

export async function sessionTypeRoutes(app: FastifyInstance) {
  app.get("/api/v1/session-types", { preHandler: guard }, async (request, reply) => {
    const query = listSessionTypesQuerySchema.parse(request.query);
    const result = await sessionTypeService.list(request.tenant.institution.id, query);
    const data = {
      sessionTypes: result.sessionTypes.map(response),
      limit: query.limit,
      offset: query.offset,
      hasMore: result.hasMore,
    };
    sessionTypeListResponseSchema.parse(data);
    return reply.status(200).send({ success: true, data });
  });

  app.get("/api/v1/session-types/:id", { preHandler: guard }, async (request, reply) => {
    const { id } = sessionTypeIdParamsSchema.parse(request.params);
    const data = response(await sessionTypeService.get(request.tenant.institution.id, id));
    sessionTypeResponseSchema.parse(data);
    return reply.status(200).send({ success: true, data });
  });

  app.post("/api/v1/session-types", { preHandler: guard }, async (request, reply) => {
    const body = createSessionTypeRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = response(await sessionTypeService.create(request.tenant.institution.id, body, actor));
    sessionTypeResponseSchema.parse(data);
    return reply.status(201).send({ success: true, data });
  });

  app.patch("/api/v1/session-types/:id", { preHandler: guard }, async (request, reply) => {
    const { id } = sessionTypeIdParamsSchema.parse(request.params);
    const body = updateSessionTypeRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = response(await sessionTypeService.update(request.tenant.institution.id, id, body, actor));
    sessionTypeResponseSchema.parse(data);
    return reply.status(200).send({ success: true, data });
  });
}
