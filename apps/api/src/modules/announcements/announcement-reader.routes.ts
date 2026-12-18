import type { FastifyInstance } from "fastify";
import {
  announcementIdParamsSchema,
  listAnnouncementsQuerySchema,
  announcementDetailSchema,
  announcementListResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { requireFeature } from "../../authorization/feature-gate.js";
import {
  announcementReadService,
} from "./announcement-read.service.js";
import { visibleAnnouncementAudiences } from "./announcement-audience.js";

const handlers = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("announcements.read"),
  requireFeature("announcements"),
] as const;

export async function announcementReaderRoutes(app: FastifyInstance) {
  // GET /api/v1/announcements — List published
  app.get("/api/v1/announcements", { preHandler: [...handlers] }, async (request, reply) => {
    const query = listAnnouncementsQuerySchema.parse(request.query);
    const visibleAudiences = visibleAnnouncementAudiences(
      request.authorization.roles,
      request.authorization.permissions.has("announcements.manage"),
    );
    const response = await announcementReadService.list(
      request.tenant.institution.id,
      query.limit,
      query.offset,
      visibleAudiences,
    );
    announcementListResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  // GET /api/v1/announcements/:announcementId — Published detail
  app.get("/api/v1/announcements/:announcementId", { preHandler: [...handlers] }, async (request, reply) => {
    const { announcementId } = announcementIdParamsSchema.parse(request.params);
    const visibleAudiences = visibleAnnouncementAudiences(
      request.authorization.roles,
      request.authorization.permissions.has("announcements.manage"),
    );
    const response = await announcementReadService.getById(
      request.tenant.institution.id,
      announcementId,
      visibleAudiences,
    );
    announcementDetailSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });
}
