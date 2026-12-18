import type { FastifyInstance } from "fastify";
import {
  announcementIdParamsSchema,
  createAnnouncementRequestSchema,
  updateAnnouncementRequestSchema,
  listAnnouncementsQuerySchema,
  announcementDetailSchema,
  announcementListResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { requireFeature } from "../../authorization/feature-gate.js";
import { resolveAnnouncementAccessPolicy } from "./announcement-policy.js";
import { announcementManagementService } from "./announcement.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

const handlers = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("announcements.manage"),
  requireFeature("announcements"),
] as const;

export async function announcementManagementRoutes(app: FastifyInstance) {
  // POST /api/v1/announcements — Create draft
  app.post("/api/v1/announcements", { preHandler: [...handlers] }, async (request, reply) => {
    const input = createAnnouncementRequestSchema.parse(request.body);
    const policy = resolveAnnouncementAccessPolicy(
      request.tenant.membership.id,
      request.authorization.permissions,
    );
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await announcementManagementService.create(
      request.tenant.institution.id,
      policy,
      input,
      actor,
    );
    announcementDetailSchema.parse(response);
    return reply.status(201).send({ success: true, data: response });
  });

  // GET /api/v1/announcements/manage — List all (drafts+published+archived)
  app.get("/api/v1/announcements/manage", { preHandler: [...handlers] }, async (request, reply) => {
    const query = listAnnouncementsQuerySchema.parse(request.query);
    const response = await announcementManagementService.list(
      request.tenant.institution.id,
      query.limit,
      query.offset,
    );
    announcementListResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  // GET /api/v1/announcements/manage/:announcementId — Detail by id
  app.get("/api/v1/announcements/manage/:announcementId", { preHandler: [...handlers] }, async (request, reply) => {
    const { announcementId } = announcementIdParamsSchema.parse(request.params);
    const response = await announcementManagementService.getById(
      request.tenant.institution.id,
      announcementId,
    );
    announcementDetailSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  // PATCH /api/v1/announcements/manage/:announcementId — Edit draft
  app.patch("/api/v1/announcements/manage/:announcementId", { preHandler: [...handlers] }, async (request, reply) => {
    const { announcementId } = announcementIdParamsSchema.parse(request.params);
    const input = updateAnnouncementRequestSchema.parse(request.body);
    const policy = resolveAnnouncementAccessPolicy(
      request.tenant.membership.id,
      request.authorization.permissions,
    );
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await announcementManagementService.patch(
      request.tenant.institution.id,
      announcementId,
      policy,
      input,
      actor,
    );
    announcementDetailSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  // POST /api/v1/announcements/manage/:announcementId/publish — Publish draft
  app.post("/api/v1/announcements/manage/:announcementId/publish", { preHandler: [...handlers] }, async (request, reply) => {
    const { announcementId } = announcementIdParamsSchema.parse(request.params);
    const policy = resolveAnnouncementAccessPolicy(
      request.tenant.membership.id,
      request.authorization.permissions,
    );
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await announcementManagementService.publish(
      request.tenant.institution.id,
      announcementId,
      policy,
      actor,
    );
    announcementDetailSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  // POST /api/v1/announcements/manage/:announcementId/archive — Archive published
  app.post("/api/v1/announcements/manage/:announcementId/archive", { preHandler: [...handlers] }, async (request, reply) => {
    const { announcementId } = announcementIdParamsSchema.parse(request.params);
    const policy = resolveAnnouncementAccessPolicy(
      request.tenant.membership.id,
      request.authorization.permissions,
    );
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await announcementManagementService.archive(
      request.tenant.institution.id,
      announcementId,
      policy,
      actor,
    );
    announcementDetailSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  // DELETE /api/v1/announcements/manage/:announcementId — Hard-delete draft only
  app.delete("/api/v1/announcements/manage/:announcementId", { preHandler: [...handlers] }, async (request, reply) => {
    const { announcementId } = announcementIdParamsSchema.parse(request.params);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    await announcementManagementService.delete(
      request.tenant.institution.id,
      announcementId,
      actor,
    );
    return reply.status(204).send();
  });
}
