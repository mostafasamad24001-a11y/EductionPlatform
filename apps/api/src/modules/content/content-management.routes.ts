import type { FastifyInstance } from "fastify";
import {
  listManagementOfferingsQuerySchema,
  managementOfferingsResponseSchema,
  listManagementContentQuerySchema,
  managementContentListResponseSchema,
  subjectOfferingIdParamsSchema,
  contentItemIdParamsSchema,
  createContentRequestSchema,
  patchContentRequestSchema,
  createContentAttachmentReservationRequestSchema,
  confirmContentAttachmentRequestSchema,
  managerContentItemSchema,
  contentAttachmentReservationResponseSchema,
  contentAttachmentConfirmResponseSchema,
  contentDownloadResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { requireFeature } from "../../authorization/feature-gate.js";
import { resolveContentAccessPolicy } from "./content-policy.js";
import { contentManagementService } from "./content.service.js";
import { contentManagementReadService } from "./content-read.service.js";
import { contentUploadService } from "./content-upload.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

const handlers = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("content.manage"),
  requireFeature("content"),
] as const;

export async function contentManagementRoutes(app: FastifyInstance) {
  const expensive = app.applyRateLimitPolicy("EXPENSIVE");
  app.get("/api/v1/content/management/offerings", { preHandler: [...handlers] }, async (request, reply) => {
    const query = listManagementOfferingsQuerySchema.parse(request.query);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await contentManagementReadService.listOfferings(request.tenant.institution.id, policy, query);
    managementOfferingsResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.get("/api/v1/content/management/offerings/:subjectOfferingId/items", { preHandler: [...handlers] }, async (request, reply) => {
    const { subjectOfferingId } = subjectOfferingIdParamsSchema.parse(request.params);
    const query = listManagementContentQuerySchema.parse(request.query);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await contentManagementReadService.listItems(request.tenant.institution.id, subjectOfferingId, policy, query);
    managementContentListResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.post("/api/v1/content/management/offerings/:subjectOfferingId/items", { preHandler: [...handlers] }, async (request, reply) => {
    subjectOfferingIdParamsSchema.parse(request.params);
    const input = createContentRequestSchema.parse(request.body);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await contentManagementService.create(request.tenant.institution.id, policy, input, actor);
    managerContentItemSchema.parse(response);
    return reply.status(201).send({ success: true, data: response });
  });

  app.get("/api/v1/content/management/items/:contentItemId", { preHandler: [...handlers] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await contentManagementReadService.getDetail(request.tenant.institution.id, contentItemId, policy);
    managerContentItemSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.patch("/api/v1/content/management/items/:contentItemId", { preHandler: [...handlers] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    const input = patchContentRequestSchema.parse(request.body);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await contentManagementService.patch(request.tenant.institution.id, contentItemId, policy, input, actor);
    managerContentItemSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.post("/api/v1/content/management/items/:contentItemId/publish", { preHandler: [...handlers] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    confirmContentAttachmentRequestSchema.parse(request.body);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await contentManagementService.publish(request.tenant.institution.id, contentItemId, policy, actor);
    managerContentItemSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.post("/api/v1/content/management/items/:contentItemId/archive", { preHandler: [...handlers] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    confirmContentAttachmentRequestSchema.parse(request.body);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await contentManagementService.archive(request.tenant.institution.id, contentItemId, policy, actor);
    managerContentItemSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.post("/api/v1/content/management/items/:contentItemId/attachment", { preHandler: [...handlers] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    const input = createContentAttachmentReservationRequestSchema.parse(request.body);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await contentUploadService.reserveAttachment(request.tenant.institution.id, contentItemId, policy, input, actor);
    contentAttachmentReservationResponseSchema.parse(response);
    return reply
      .header("Cache-Control", "private, no-store, max-age=0")
      .header("Pragma", "no-cache")
      .status(201)
      .send({ success: true, data: response });
  });

  app.post("/api/v1/content/management/items/:contentItemId/attachment/confirm", { preHandler: [...handlers] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    confirmContentAttachmentRequestSchema.parse(request.body);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await contentUploadService.confirmAttachment(request.tenant.institution.id, contentItemId, policy, actor);
    contentAttachmentConfirmResponseSchema.parse(response);
    return reply
      .header("Cache-Control", "private, no-store, max-age=0")
      .header("Pragma", "no-cache")
      .status(200)
      .send({ success: true, data: response });
  });

  app.get("/api/v1/content/management/items/:contentItemId/download", { preHandler: [...handlers, expensive] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    const policy = resolveContentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await contentManagementReadService.download(request.tenant.institution.id, contentItemId, policy);
    contentDownloadResponseSchema.parse(response);
    return reply
      .header("Cache-Control", "private, no-store, max-age=0")
      .header("Pragma", "no-cache")
      .status(200)
      .send({ success: true, data: response });
  });
}
