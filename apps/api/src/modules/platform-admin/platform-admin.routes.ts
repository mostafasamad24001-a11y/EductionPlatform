import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import {
  createInstitutionRequestSchema,
  grantPlatformAdministratorRequestSchema,
  grantPlatformAdministratorResponseSchema,
  institutionLifecycleRequestSchema,
  listPlatformAdministratorsQuerySchema,
  listPlatformAdministratorsResponseSchema,
  listPlatformAuditEventsQuerySchema,
  listPlatformAuditEventsResponseSchema,
  listPlatformInstitutionsQuerySchema,
  listPlatformInstitutionsResponseSchema,
  listPlatformUsersQuerySchema,
  listPlatformUsersResponseSchema,
  platformAuditEventDetailResponseSchema,
  platformAuditIdParamsSchema,
  platformInstitutionDetailResponseSchema,
  platformInstitutionIdParamsSchema,
  platformUserDetailResponseSchema,
  platformUserIdParamsSchema,
  revokePlatformAdministratorParamsSchema,
  revokePlatformAdministratorResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requirePlatformAdmin } from "../../authorization/require-platform-admin.js";
import { toJsonSchema, errorSchemas } from "../../openapi/index.js";
import { platformAdminService } from "./platform-admin.service.js";
import { platformAuditService } from "./platform-audit.service.js";
import { platformInstitutionService } from "./platform-institution.service.js";
import { platformUserService } from "./platform-user.service.js";

/**
 * Platform Admin V1 — operational API (Phase 3), base prefix `/api/v1/platform`.
 *
 * Pipeline for every route: `[requireIdentity, requirePlatformAdmin]` only.
 * Deliberately NOT `requireTenant`, `requireAuthorization` or
 * `requirePermission` — this is the global plane (plan §12, §14). The
 * `X-Institution-Id` header is ignored: tenant context never gates a platform
 * route, and no `platform.*` permission key is consumed.
 *
 * AppErrors propagate to the central `setErrorHandler` in `app.ts`, which
 * renders `{ success: false, error: { code, message } }`. Zod failures on
 * body/query/params surface as the existing 400 `VALIDATION_ERROR`.
 */
const handlers = [requireIdentity, requirePlatformAdmin] as const;

export async function platformAdminRoutes(app: FastifyInstance) {
  app.get(
    "/api/v1/platform/administrators",
    { preHandler: [...handlers] },
    async (request, reply) => {
      const query = listPlatformAdministratorsQuerySchema.parse(request.query);
      const result = await platformAdminService.list(query);
      listPlatformAdministratorsResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.post(
    "/api/v1/platform/administrators",
    { preHandler: [...handlers] },
    async (request, reply) => {
      const body = grantPlatformAdministratorRequestSchema.parse(request.body);
      const result = await platformAdminService.grant(body);
      grantPlatformAdministratorResponseSchema.parse(result);
      return reply
        .status(result.created ? 201 : 200)
        .send({ success: true, data: result });
    },
  );

  app.post(
    "/api/v1/platform/administrators/:platformAdministratorId/revoke",
    { preHandler: [...handlers] },
    async (request, reply) => {
      const params = revokePlatformAdministratorParamsSchema.parse(request.params);
      const result = await platformAdminService.revoke(
        params.platformAdministratorId,
        request.platformAdmin.userId,
      );
      revokePlatformAdministratorResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.get(
    "/api/v1/platform/institutions",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Platform"],
        operationId: "listPlatformInstitutions",
        summary: "List institutions (global, unscoped)",
        description:
          "Bounded global institution list (200). Supports status filter, case-insensitive search over name and slug (`search`), and ordering via `sortBy`/`sortDirection` with `id` as the deterministic tiebreaker. Defaults: `createdAt` DESC, limit 20. No tenant scope, no membership join (plan §19/§20).",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(listPlatformInstitutionsQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(listPlatformInstitutionsResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const query = listPlatformInstitutionsQuerySchema.parse(request.query);
      const result = await platformInstitutionService.list(query);
      listPlatformInstitutionsResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.get(
    "/api/v1/platform/institutions/:institutionId",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Platform"],
        operationId: "getPlatformInstitution",
        summary: "Institution detail",
        description:
          "Single institution detail (200). Includes `configReady`: true when the institution's `institution_configs` row exists. Unknown id → 404 INSTITUTION_NOT_FOUND.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(platformInstitutionIdParamsSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(platformInstitutionDetailResponseSchema),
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
      const params = platformInstitutionIdParamsSchema.parse(request.params);
      const result = await platformInstitutionService.getById(params.institutionId);
      platformInstitutionDetailResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  // -------------------------------------------------------------------------
  // Global user directory — read-only cross-institution search and a single
  // user's membership overview (Phase 3 — Prompt 5). Same global pipeline as
  // every other route here: no tenant scope, no mutation, no impersonation.
  // -------------------------------------------------------------------------

  app.get(
    "/api/v1/platform/users",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Platform"],
        operationId: "listPlatformUsers",
        summary: "List application users (global, unscoped)",
        description:
          "Bounded global application-user directory (200). Supports account `status` filter, case-insensitive search over email, display name and first/last name (`search`), and ordering via `sortBy`/`sortDirection` with `id` as the deterministic tiebreaker. Defaults: `createdAt` DESC, limit 20. Each item carries `membershipCount` and `activeMembershipCount` aggregated across every institution; no tenant scope and no membership join in the read itself (Phase 3 — Prompt 5).",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(listPlatformUsersQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(listPlatformUsersResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const query = listPlatformUsersQuerySchema.parse(request.query);
      const result = await platformUserService.list(query);
      listPlatformUsersResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.get(
    "/api/v1/platform/users/:applicationUserId",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Platform"],
        operationId: "getPlatformUser",
        summary: "Application user detail",
        description:
          "Single application user with a read-only cross-institution membership overview (200): each membership reports its own status, join date, role keys and the owning institution's id, name, slug and status. No membership mutation, no impersonation and no auth-provider data. Unknown id → 404 APPLICATION_USER_NOT_FOUND.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(platformUserIdParamsSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(platformUserDetailResponseSchema),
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
      const params = platformUserIdParamsSchema.parse(request.params);
      const result = await platformUserService.getById(params.applicationUserId);
      platformUserDetailResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  // -------------------------------------------------------------------------
  // Global Audit Explorer — read-only cross-institution audit events
  // (Phase 3 — Prompt 6). Same global pipeline as every other route here:
  // no tenant scope, no mutation, no impersonation.
  // -------------------------------------------------------------------------

  app.get(
    "/api/v1/platform/audit",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Platform"],
        operationId: "listPlatformAuditEvents",
        summary: "List audit events (global, unscoped)",
        description:
          "Bounded global audit event list (200). Supports date range (`from`/`to`), scope filter (`tenant`/`platform`), institution filter, actor filter, action filter, target entity/type filter, and ordering via `sortDirection` with `id` as the deterministic tiebreaker. Defaults: `createdAt` DESC, limit 20. No tenant scope and no membership join — platform events are included where the actor is a platform administrator. Unknown query keys are rejected (400 VALIDATION_ERROR).",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(listPlatformAuditEventsQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(listPlatformAuditEventsResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const query = listPlatformAuditEventsQuerySchema.parse(request.query);
      if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
        throw new ZodError([
          {
            code: "custom",
            path: ["from"],
            message: '"from" must be earlier than or equal to "to"',
          },
        ]);
      }
      const result = await platformAuditService.list(query);
      listPlatformAuditEventsResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.get(
    "/api/v1/platform/audit/:auditId",
    {
      preHandler: [...handlers],
      schema: {
        tags: ["Platform"],
        operationId: "getPlatformAuditEvent",
        summary: "Audit event detail",
        description:
          "Single audit event with safe projected metadata (200). Returns the event structure plus `metadata` containing only allowlisted, redacted fields. Unknown id → 404 AUDIT_LOG_NOT_FOUND.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(platformAuditIdParamsSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(platformAuditEventDetailResponseSchema),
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
      const params = platformAuditIdParamsSchema.parse(request.params);
      const result = await platformAuditService.getById(params.auditId);
      platformAuditEventDetailResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  // -------------------------------------------------------------------------
  // Institution lifecycle — create, suspend, reactivate, archive
  // (Phase 3 — Prompt 3). MUTATION rate-limit policy; audit is written
  // inside the lifecycle transaction; realtime revocation is post-commit.
  // -------------------------------------------------------------------------

  app.post(
    "/api/v1/platform/institutions",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Platform"],
        operationId: "createPlatformInstitution",
        summary: "Create a new institution",
        description:
          "Create a new institution (201). The institution starts in the `active` status. A duplicate slug is rejected with 409 INSTITUTION_SLUG_CONFLICT. The institution configuration row is bootstrapped lazily by the tenant configuration aggregate, never eagerly here.",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(createInstitutionRequestSchema),
        response: {
          201: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(platformInstitutionDetailResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const body = createInstitutionRequestSchema.parse(request.body);
      const result = await platformInstitutionService.create(body, {
        platformAdministratorId: request.platformAdmin.id,
        displayName: request.auth.user.displayName ?? null,
      });
      platformInstitutionDetailResponseSchema.parse(result);
      return reply.status(201).send({ success: true, data: result });
    },
  );

  app.post(
    "/api/v1/platform/institutions/:institutionId/suspend",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Platform"],
        operationId: "suspendPlatformInstitution",
        summary: "Suspend an institution",
        description:
          "Suspend an active institution (200). Live realtime subscriptions and SSE streams for the institution are revoked post-commit. An archived institution cannot be suspended (409 INVALID_INSTITUTION_TRANSITION).",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(platformInstitutionIdParamsSchema),
        body: toJsonSchema(institutionLifecycleRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(platformInstitutionDetailResponseSchema),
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
      const params = platformInstitutionIdParamsSchema.parse(request.params);
      const body = institutionLifecycleRequestSchema.parse(request.body);
      const result = await platformInstitutionService.transition(
        params.institutionId,
        "suspended",
        body.reason,
        {
          platformAdministratorId: request.platformAdmin.id,
          displayName: request.auth.user.displayName ?? null,
        },
      );
      platformInstitutionDetailResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.post(
    "/api/v1/platform/institutions/:institutionId/reactivate",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Platform"],
        operationId: "reactivatePlatformInstitution",
        summary: "Reactivate a suspended institution",
        description:
          "Reactivate a suspended institution (200). An archived institution cannot be reactivated (409 INVALID_INSTITUTION_TRANSITION).",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(platformInstitutionIdParamsSchema),
        body: toJsonSchema(institutionLifecycleRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(platformInstitutionDetailResponseSchema),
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
      const params = platformInstitutionIdParamsSchema.parse(request.params);
      const body = institutionLifecycleRequestSchema.parse(request.body);
      const result = await platformInstitutionService.transition(
        params.institutionId,
        "active",
        body.reason,
        {
          platformAdministratorId: request.platformAdmin.id,
          displayName: request.auth.user.displayName ?? null,
        },
      );
      platformInstitutionDetailResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.post(
    "/api/v1/platform/institutions/:institutionId/archive",
    {
      preHandler: [...handlers, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Platform"],
        operationId: "archivePlatformInstitution",
        summary: "Archive an institution",
        description:
          "Archive an active or suspended institution (200). Archival is terminal — an archived institution cannot be reactivated or archived again (409 INVALID_INSTITUTION_TRANSITION). Live realtime subscriptions and SSE streams for the institution are revoked post-commit.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(platformInstitutionIdParamsSchema),
        body: toJsonSchema(institutionLifecycleRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(platformInstitutionDetailResponseSchema),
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
      const params = platformInstitutionIdParamsSchema.parse(request.params);
      const body = institutionLifecycleRequestSchema.parse(request.body);
      const result = await platformInstitutionService.transition(
        params.institutionId,
        "archived",
        body.reason,
        {
          platformAdministratorId: request.platformAdmin.id,
          displayName: request.auth.user.displayName ?? null,
        },
      );
      platformInstitutionDetailResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );
}
