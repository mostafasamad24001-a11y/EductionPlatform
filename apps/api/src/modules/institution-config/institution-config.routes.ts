import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import {
  institutionConfigResponseSchema,
  institutionEffectiveSettingsResponseSchema,
  updateInstitutionConfigRequestSchema,
} from "@education-template/shared";
import { toJsonSchema, errorSchemas } from "../../openapi/index.js";
import { institutionConfigService } from "./institution-config.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Institution configuration routes — tenant-scoped.
 *
 * GET   /api/v1/institution-config            — read the configuration aggregate
 * GET   /api/v1/institution-config/effective   — member-safe operational settings
 * PATCH /api/v1/institution-config            — partial update with optimistic locking
 *
 * The aggregate read and the write require an identity, a resolved
 * institution, an authorized principal and the existing
 * `institutions.manage` permission (no new permission is introduced). The
 * effective read stops at `requireAuthorization`: every active member needs
 * the timezone, language, week window and support contact, so gating it on an
 * admin permission would push members back to browser-local defaults. The
 * PATCH additionally charges the MUTATION rate-limit policy.
 *
 * The route layer parses inputs and serializes outputs only; every domain rule
 * lives in the service.
 */
export async function institutionConfigRoutes(
  app: FastifyInstance,
): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/institution-config — read the configuration
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/institution-config",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("institutions.manage"),
      ],
      schema: {
        tags: ["Institution"],
        operationId: "getInstitutionConfig",
        summary: "Get institution configuration",
        description:
          "Read the operational configuration for the current institution as one aggregate: localization, branding, feature surfaces and communication contacts.",
        security: [{ bearerAuth: [] }],
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(institutionConfigResponseSchema),
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request, reply) => {
      const data = await institutionConfigService.getConfig(
        request.tenant.institution.id,
      );

      institutionConfigResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");

      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/institution-config/effective — member-safe operational view
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/institution-config/effective",
    {
      preHandler: [requireIdentity, requireTenant, requireAuthorization],
      schema: {
        tags: ["Institution"],
        operationId: "getInstitutionEffectiveSettings",
        summary: "Get effective institution settings",
        description:
          "Read the operational settings every member renders with: institution timezone, supported/default locale, week start day, the default academic year and the support contact. Deliberately readable without `institutions.manage`, and deliberately narrower than the configuration aggregate — no version, no summary, no branding, no feature flags.",
        security: [{ bearerAuth: [] }],
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(institutionEffectiveSettingsResponseSchema),
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const data = await institutionConfigService.getEffectiveSettings(
        request.tenant.institution.id,
      );

      institutionEffectiveSettingsResponseSchema.parse(data);
      reply.header("Cache-Control", "private, no-store, max-age=0");

      return reply.status(200).send({ success: true, data });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/institution-config — partial update (optimistic locking)
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/institution-config",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("institutions.manage"),
        app.applyRateLimitPolicy("MUTATION"),
      ],
      schema: {
        tags: ["Institution"],
        operationId: "updateInstitutionConfig",
        summary: "Update institution configuration",
        description:
          "Apply a partial update to the institution configuration. `expectedVersion` must match the stored version or the request fails with 409 CONFIG_VERSION_CONFLICT and nothing is written.",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(updateInstitutionConfigRequestSchema),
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
      const body = updateInstitutionConfigRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const data = await institutionConfigService.updateConfig(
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
