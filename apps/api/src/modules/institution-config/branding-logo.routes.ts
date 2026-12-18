import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import {
  confirmInstitutionLogoUploadRequestSchema,
  institutionConfigResponseSchema,
  removeInstitutionLogoRequestSchema,
  reserveInstitutionLogoUploadRequestSchema,
  reserveInstitutionLogoUploadResponseSchema,
} from "@education-template/shared";
import { toJsonSchema, errorSchemas } from "../../openapi/index.js";
import { institutionConfigService } from "./institution-config.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Institution branding logo routes — tenant-scoped, authoritative institution
 * configuration version protected at every state transition.
 *
 * Flow: reserve (validate intent, issue signed write capability under a
 * generated object key) → browser uploads bytes directly to the capability
 * URL → confirm (server detects the real raster type, normalises, and CASes
 * the config version) → optional remove. The capability-based upload path
 * reuses the Phase-1 StorageProvider contract; no second upload pipeline.
 */
export async function brandingLogoRoutes(app: FastifyInstance): Promise<void> {
  const guards = [
    requireIdentity,
    requireTenant,
    requireAuthorization,
    requirePermission("institutions.manage"),
  ];

  // -------------------------------------------------------------------------
  // POST /api/v1/institution-config/branding/logo/reservations
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/institution-config/branding/logo/reservations",
    {
      preHandler: [...guards, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Institution"],
        operationId: "reserveInstitutionLogoUpload",
        summary: "Reserve a signed write capability for an institution logo upload",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(reserveInstitutionLogoUploadRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(reserveInstitutionLogoUploadResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
          413: errorSchemas.ApiError,
          415: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const body = reserveInstitutionLogoUploadRequestSchema.parse(request.body);
      const data = await institutionConfigService.reserveLogoUpload(
        request.tenant.institution.id,
        body,
      );
      reserveInstitutionLogoUploadResponseSchema.parse(data);
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/institution-config/branding/logo/confirm
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/institution-config/branding/logo/confirm",
    {
      preHandler: [...guards, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Institution"],
        operationId: "confirmInstitutionLogoUpload",
        summary: "Confirm the staged logo upload and bind it to branding",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(confirmInstitutionLogoUploadRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(institutionConfigResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
          413: errorSchemas.ApiError,
          415: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const body = confirmInstitutionLogoUploadRequestSchema.parse(request.body);
      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };
      const data = await institutionConfigService.confirmLogoUpload(
        request.tenant.institution.id,
        body,
        actor,
      );
      institutionConfigResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/institution-config/branding/logo/remove
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/institution-config/branding/logo/remove",
    {
      preHandler: [...guards, app.applyRateLimitPolicy("MUTATION")],
      schema: {
        tags: ["Institution"],
        operationId: "removeInstitutionLogo",
        summary: "Remove the institution's brand logo",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(removeInstitutionLogoRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(institutionConfigResponseSchema),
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
      const body = removeInstitutionLogoRequestSchema.parse(request.body);
      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };
      const data = await institutionConfigService.removeLogoUpload(
        request.tenant.institution.id,
        body,
        actor,
      );
      institutionConfigResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");
      return reply.status(200).send({ success: true, data });
    },
  );
}
