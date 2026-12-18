import type { FastifyInstance } from "fastify";
import { requireIdentity, requireTenant, requireAuthorization, requirePermission } from "../../authorization/index.js";
import {
  notificationIdParamsSchema,
  listNotificationsQuerySchema,
} from "@education-template/shared";
import * as notificationService from "./notification.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

const handlers = [requireIdentity, requireTenant, requireAuthorization, requirePermission("notifications.read")] as const;

export async function notificationRoutes(app: FastifyInstance) {
  // GET /api/v1/notifications
  app.get("/api/v1/notifications", { preHandler: [...handlers] }, async (request, reply) => {
    const query = listNotificationsQuerySchema.parse(request.query);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;

    const result = await notificationService.list(institutionId, membershipId, {
      limit: query.limit,
      offset: query.offset,
      unreadOnly: query.unreadOnly,
    });

    return reply.status(200).send({ success: true, data: result });
  });

  // GET /api/v1/notifications/unread-count
  app.get("/api/v1/notifications/unread-count", { preHandler: [...handlers] }, async (request, reply) => {
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;

    const result = await notificationService.unreadCount(institutionId, membershipId);

    return reply.status(200).send({ success: true, data: result });
  });

  // POST /api/v1/notifications/:notificationId/read
  app.post("/api/v1/notifications/:notificationId/read", { preHandler: [...handlers] }, async (request, reply) => {
    const { notificationId } = notificationIdParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;

    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };

    const result = await notificationService.markOneRead(institutionId, membershipId, notificationId, actor);

    return reply.status(200).send({ success: true, data: result });
  });

  // POST /api/v1/notifications/read-all
  app.post("/api/v1/notifications/read-all", { preHandler: [...handlers] }, async (request, reply) => {
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;

    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };

    const result = await notificationService.markAllRead(institutionId, membershipId, actor);

    return reply.status(200).send({ success: true, data: result });
  });
}
