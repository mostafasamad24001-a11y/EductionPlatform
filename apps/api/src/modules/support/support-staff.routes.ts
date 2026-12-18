import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  addSupportReplyRequestSchema,
  addSupportInternalNoteRequestSchema,
  supportStatusActionRequestSchema,
  supportCaseIdParamsSchema,
  supportCaseMessageAttachmentParamsSchema,
  supportAttachmentAccessResponseSchema,
  staffSupportCaseDetailSchema,
  staffSupportCaseListResponseSchema,
  staffSupportMessageSchema,
  listSupportCasesQuerySchema,
  supportQueueCountsSchema,
  listSupportTimelineQuerySchema,
  staffSupportTimelineListResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { toJsonSchema, errorSchemas } from "../../openapi/index.js";
import { supportStaffService } from "./support-staff.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Support V2 staff routes (Phase 8, Prompt 7).
 *
 * Staff authority is the `support.cases.manage` permission — a fine-grained
 * permission, never a raw role-name shortcut. Platform Admin holds no such
 * permission in any tenant and therefore never reaches these handlers.
 * Public reply and internal note are SEPARATE routes: the reply route has no
 * visibility knob, and the note route is unreachable without the permission.
 */

const handlers = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("support.cases.manage"),
] as const;

function toActor(request: FastifyRequest): ActorContext {
  return {
    institutionId: request.tenant.institution.id,
    actorMembershipId: request.tenant.membership.id,
    actorDisplayName: request.auth?.user?.displayName ?? null,
    actorRoles: request.authorization.roles,
  };
}

export async function supportStaffRoutes(app: FastifyInstance) {
  // -------------------------------------------------------------------------
  // GET /api/v1/support/manage — staff queue list (status-filterable)
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/manage",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "listSupportCases",
        summary: "List the institution's support cases (support staff)",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(listSupportCasesQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(staffSupportCaseListResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const query = listSupportCasesQuerySchema.parse(request.query);
      const data = await supportStaffService.listCases(
        request.tenant.institution.id,
        query,
      );
      staffSupportCaseListResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/support/manage/counts — server-computed queue counts
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/manage/counts",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "getSupportQueueCounts",
        summary: "Aggregate support case counts by status (support staff)",
        security: [{ bearerAuth: [] }],
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(supportQueueCountsSchema),
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const data = await supportStaffService.getQueueCounts(
        request.tenant.institution.id,
      );
      supportQueueCountsSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/support/manage/:caseId/timeline — staff case timeline
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/manage/:caseId/timeline",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "getSupportCaseStaffTimeline",
        summary: "Read a support case activity timeline (support staff)",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        querystring: toJsonSchema(listSupportTimelineQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(staffSupportTimelineListResponseSchema),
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
      const data = await supportStaffService.getTimeline(
        request.tenant.institution.id,
        caseId,
        limit,
        offset,
      );
      staffSupportTimelineListResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/support/manage/:caseId — full case (incl. internal notes)
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/manage/:caseId",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "getSupportCase",
        summary: "Read a support case with full conversation (support staff)",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(staffSupportCaseDetailSchema),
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
      const data = await supportStaffService.getCaseDetail(
        request.tenant.institution.id,
        caseId,
      );
      staffSupportCaseDetailSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/support/manage/:caseId/replies — staff public reply
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/support/manage/:caseId/replies",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Support"],
        operationId: "addSupportCaseStaffReply",
        summary: "Add a public reply to a support case (support staff)",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        body: toJsonSchema(addSupportReplyRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(staffSupportMessageSchema),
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
      const data = await supportStaffService.addPublicReply(
        request.tenant.institution.id,
        caseId,
        body,
        toActor(request),
      );
      staffSupportMessageSchema.parse(data);
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/support/manage/:caseId/internal-notes — staff-only note
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/support/manage/:caseId/internal-notes",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Support"],
        operationId: "addSupportCaseInternalNote",
        summary: "Add a support-team-only internal note (never shown to the requester)",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        body: toJsonSchema(addSupportInternalNoteRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(staffSupportMessageSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const { caseId } = supportCaseIdParamsSchema.parse(request.params);
      const body = addSupportInternalNoteRequestSchema.parse(request.body);
      const data = await supportStaffService.addInternalNote(
        request.tenant.institution.id,
        caseId,
        body,
        toActor(request),
      );
      staffSupportMessageSchema.parse(data);
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/support/manage/:caseId/status-actions — explicit lifecycle
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/support/manage/:caseId/status-actions",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Support"],
        operationId: "applySupportCaseStatusAction",
        summary: "Apply an explicit status action (start / resolve / close / reopen)",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(supportCaseIdParamsSchema),
        body: toJsonSchema(supportStatusActionRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(staffSupportCaseDetailSchema),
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
      const body = supportStatusActionRequestSchema.parse(request.body);
      const data = await supportStaffService.applyStatusAction(
        request.tenant.institution.id,
        caseId,
        body.action,
        body.expectedVersion,
        toActor(request),
      );
      staffSupportCaseDetailSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /.../manage/:caseId/messages/:messageId/attachments/:attachmentId/access
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/support/manage/:caseId/messages/:messageId/attachments/:attachmentId/access",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Support"],
        operationId: "accessSupportStaffAttachment",
        summary: "Mint a short-lived signed read capability for a case attachment (support staff)",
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
      const data = await supportStaffService.attachmentAccess(
        request.tenant.institution.id,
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
