import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicCohortService } from "./academic-cohort.service.js";
import {
  createAcademicCohortRequestSchema,
  updateAcademicCohortRequestSchema,
  academicCohortResponseSchema,
  academicCohortListResponseSchema,
  listAcademicCohortsQuerySchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { toJsonSchema, errorSchemas } from "../../openapi/index.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";

/**
 * Academic cohort management routes — tenant-scoped.
 *
 * GET    /api/v1/academic-cohorts        — list cohorts (optional ?academicYearId=)
 * GET    /api/v1/academic-cohorts/:id    — get cohort by ID
 * POST   /api/v1/academic-cohorts        — create cohort
 * PATCH  /api/v1/academic-cohorts/:id    — update cohort
 * DELETE /api/v1/academic-cohorts/:id    — delete cohort
 *
 * All routes are tenant-scoped via X-Institution-Id header.
 * Authorization: requireIdentity + requireTenant + requireAuthorization + permissions.
 */
export async function academicCohortRoutes(
  app: FastifyInstance,
): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/academic-cohorts — list cohorts
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-cohorts",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "List academic cohorts",
        description: "List all academic cohorts for the current institution, optionally filtered by academic year.",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(listAcademicCohortsQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(academicCohortListResponseSchema),
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { academicYearId } = listAcademicCohortsQuerySchema.parse(request.query) as { academicYearId?: string };

      const cohorts = await academicCohortService.listAcademicCohorts(
        request.tenant.institution.id,
        academicYearId,
      );

      const response = {
        academicCohorts: cohorts.map((cohort) => ({
          id: cohort.id,
          institutionId: cohort.institutionId,
          academicYearId: cohort.academicYearId,
          academicProgramId: cohort.academicProgramId,
          academicLevelId: cohort.academicLevelId,
          parentCohortId: cohort.parentCohortId,
          name: cohort.name,
          capacity: cohort.capacity,
          status: cohort.status,
          createdAt: cohort.createdAt.toISOString(),
          updatedAt: cohort.updatedAt.toISOString(),
        })),
      };

      academicCohortListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/academic-cohorts/:id — get cohort by ID
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-cohorts/:id",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Get academic cohort by ID",
        description: "Retrieve a single academic cohort by its UUID.",
        security: [{ bearerAuth: [] }],
        params: academicIdParamsJsonSchema(),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(academicCohortResponseSchema),
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const cohort = await academicCohortService.getAcademicCohort(
        id,
        request.tenant.institution.id,
      );

      const response = {
        id: cohort.id,
        institutionId: cohort.institutionId,
        academicYearId: cohort.academicYearId,
        academicProgramId: cohort.academicProgramId,
        academicLevelId: cohort.academicLevelId,
        parentCohortId: cohort.parentCohortId,
        name: cohort.name,
        capacity: cohort.capacity,
        status: cohort.status,
        createdAt: cohort.createdAt.toISOString(),
        updatedAt: cohort.updatedAt.toISOString(),
      };

      academicCohortResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/academic-cohorts — create cohort
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/academic-cohorts",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Create academic cohort",
        description: "Create a new academic cohort in the current institution.",
        security: [{ bearerAuth: [] }],
        body: toJsonSchema(createAcademicCohortRequestSchema),
        response: {
          201: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(academicCohortResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const body = createAcademicCohortRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const cohort = await academicCohortService.createAcademicCohort(
        {
          academic_year_id: body.academicYearId,
          academic_program_id: body.academicProgramId ?? null,
          academic_level_id: body.academicLevelId ?? null,
          parent_cohort_id: body.parentCohortId ?? null,
          name: body.name,
          capacity: body.capacity ?? null,
          status: body.status ?? "active",
        },
        request.tenant.institution.id,
        actor,
      );

      const response = {
        id: cohort.id,
        institutionId: cohort.institutionId,
        academicYearId: cohort.academicYearId,
        academicProgramId: cohort.academicProgramId,
        academicLevelId: cohort.academicLevelId,
        parentCohortId: cohort.parentCohortId,
        name: cohort.name,
        capacity: cohort.capacity,
        status: cohort.status,
        createdAt: cohort.createdAt.toISOString(),
        updatedAt: cohort.updatedAt.toISOString(),
      };

      academicCohortResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/academic-cohorts/:id — update cohort
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/academic-cohorts/:id",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Update academic cohort",
        description: "Update an existing academic cohort.",
        security: [{ bearerAuth: [] }],
        params: academicIdParamsJsonSchema(),
        body: toJsonSchema(updateAcademicCohortRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(academicCohortResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateAcademicCohortRequestSchema.parse(request.body);

      const updateData: {
        academic_year_id?: string;
        academic_program_id?: string | null;
        academic_level_id?: string | null;
        parent_cohort_id?: string | null;
        name?: string;
        capacity?: number | null;
        status?: "active" | "archived";
      } = {};

      if (body.academicYearId !== undefined) {
        updateData.academic_year_id = body.academicYearId;
      }
      if (body.academicProgramId !== undefined) {
        updateData.academic_program_id = body.academicProgramId;
      }
      if (body.academicLevelId !== undefined) {
        updateData.academic_level_id = body.academicLevelId;
      }
      if (body.parentCohortId !== undefined) {
        updateData.parent_cohort_id = body.parentCohortId;
      }
      if (body.name !== undefined) {
        updateData.name = body.name;
      }
      if (body.capacity !== undefined) {
        updateData.capacity = body.capacity;
      }
      if (body.status !== undefined) {
        updateData.status = body.status;
      }

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const cohort = await academicCohortService.updateAcademicCohort(
        id,
        request.tenant.institution.id,
        updateData,
        actor,
      );

      const response = {
        id: cohort.id,
        institutionId: cohort.institutionId,
        academicYearId: cohort.academicYearId,
        academicProgramId: cohort.academicProgramId,
        academicLevelId: cohort.academicLevelId,
        parentCohortId: cohort.parentCohortId,
        name: cohort.name,
        capacity: cohort.capacity,
        status: cohort.status,
        createdAt: cohort.createdAt.toISOString(),
        updatedAt: cohort.updatedAt.toISOString(),
      };

      academicCohortResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/academic-cohorts/:id — delete cohort
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/academic-cohorts/:id",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Delete academic cohort",
        description: "Delete an academic cohort.",
        security: [{ bearerAuth: [] }],
        params: academicIdParamsJsonSchema(),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: {
                type: "object",
                required: ["deleted"],
                properties: { deleted: { type: "boolean", const: true } },
              },
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      await academicCohortService.deleteAcademicCohort(
        id,
        request.tenant.institution.id,
        actor,
      );

      return reply.status(200).send({
        success: true,
        data: { deleted: true },
      });
    },
  );
}
