import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  createSupportCaseRequestSchema,
  addSupportReplyRequestSchema,
  supportAttachmentReservationRequestSchema,
  supportAttachmentReservationResponseSchema,
  supportAttachmentAccessResponseSchema,
  supportCaseIdParamsSchema,
  supportCaseMessageAttachmentParamsSchema,
  supportCaseDetailSchema,
  supportCaseListResponseSchema,
  supportMessageSchema,
  listOwnSupportCasesQuerySchema,
  listSupportTimelineQuerySchema,
  requesterSupportTimelineListResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { toJsonSchema, errorSchemas } from "../../openapi/index.js";
import { supportCaseService } from "./support-case.service.js";
import { supportAttachmentsService } from "./support-attachments.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Support V2 requester routes (Phase 8, Prompt 7).
 *
 * Every route is guarded by identity + tenant + authorization + the
 * `support.cases.create` support-participation permission. Ownership of an
 * individual case is enforced in the service through the server-derived
 * membership id — a caller never supplies an owner id.
 */

const handlers = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("support.cases.create"),
] as const;

function toActor(request: FastifyRequest): ActorContext {
  return {
    institutionId: request.tenant.institution.id,
    actorMembershipId: request.tenant.membership.id,
    actorDisplayName: request.auth?.user?.displayName ?? null,
    actorRoles: request.authorization.roles,
  };
}

export async function supportRequesterRoutes(app: FastifyInstance) {
  // -------------------------------------------------------------------------
  // POST /api/v1/support/cases — open a new case (description = first reply)
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/support/cases",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Support"],
        operationId: "createSupportCase",
        summary: "Open a new support case",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(createSupportCaseRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(supportCaseDetailSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const body = createSupportCaseRequestSchema.parse(request.body);
      const data = await supportCaseService.create(
        request.tenant.institution.id,
        body,
        toActor(request),
      );
      supportCaseDetailSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/support/cases — list the caller's own cases
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/cases",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "listOwnSupportCases",
        summary: "List the authenticated member's own support cases",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(listOwnSupportCasesQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(supportCaseListResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const query = listOwnSupportCasesQuerySchema.parse(request.query);
      const data = await supportCaseService.listOwn(
        request.tenant.institution.id,
        request.tenant.membership.id,
        query,
      );
      supportCaseListResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/support/cases/:caseId — own case detail (public messages only)
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/cases/:caseId",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "getOwnSupportCase",
        summary: "Read one of the caller's own support cases",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(supportCaseDetailSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { caseId } = supportCaseIdParamsSchema.parse(request.params);
      const data = await supportCaseService.getOwnDetail(
        request.tenant.institution.id,
        request.tenant.membership.id,
        caseId,
      );
      supportCaseDetailSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/support/cases/:caseId/timeline — requester case timeline
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/cases/:caseId/timeline",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "getOwnSupportCaseTimeline",
        summary: "Read a support case activity timeline (requester)",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        querystring: toJsonSchema(listSupportTimelineQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(requesterSupportTimelineListResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { caseId } = supportCaseIdParamsSchema.parse(request.params);
      const { limit, offset } = listSupportTimelineQuerySchema.parse(request.query);
      const data = await supportCaseService.getTimeline(
        request.tenant.institution.id,
        request.tenant.membership.id,
        caseId,
        limit,
        offset,
      );
      requesterSupportTimelineListResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/support/cases/:caseId/replies — requester public reply
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/support/cases/:caseId/replies",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Support"],
        operationId: "addSupportCaseReply",
        summary: "Add a public reply to the caller's own support case",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        body: toJsonSchema(addSupportReplyRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(supportMessageSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const { caseId } = supportCaseIdParamsSchema.parse(request.params);
      const body = addSupportReplyRequestSchema.parse(request.body);
      const data = await supportCaseService.addReply(
        request.tenant.institution.id,
        request.tenant.membership.id,
        caseId,
        body,
        toActor(request),
      );
      supportMessageSchema.parse(data);
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/support/attachment-reservations — staged upload capability
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/support/attachment-reservations",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("STORAGE_OPERATION")],
      schema: {
        tags: ["Support"],
        operationId: "reserveSupportAttachment",
        summary: "Reserve a private staged upload capability for a support attachment",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(supportAttachmentReservationRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(supportAttachmentReservationResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          413: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const body = supportAttachmentReservationRequestSchema.parse(request.body);
      const data = await supportAttachmentsService.reserve(
        request.tenant.institution.id,
        body,
      );
      supportAttachmentReservationResponseSchema.parse(data);
      return reply
        .header("Cache-Control", "private, no-store, max-age=0")
        .header("Pragma", "no-cache")
        .status(200)
        .send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /.../attachments/:attachmentId/access — short-lived signed read
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/cases/:caseId/messages/:messageId/attachments/:attachmentId/access",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "accessSupportCaseAttachment",
        summary: "Mint a short-lived signed read capability for a case attachment",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseMessageAttachmentParamsSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(supportAttachmentAccessResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { caseId, messageId, attachmentId } =
        supportCaseMessageAttachmentParamsSchema.parse(request.params);
      const data = await supportCaseService.attachmentAccess(
        request.tenant.institution.id,
        request.tenant.membership.id,
        caseId,
        messageId,
        attachmentId,
        toActor(request),
      );
      supportAttachmentAccessResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );
}
