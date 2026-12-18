import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicLevelService } from "./academic-level.service.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import {
  createAcademicLevelRequestSchema,
  updateAcademicLevelRequestSchema,
  academicLevelResponseSchema,
  academicLevelListResponseSchema,
  listAcademicLevelsQuerySchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Academic level management routes — tenant-scoped.
 *
 * GET    /api/v1/academic-levels        — list levels (optional ?academicProgramId=)
 * GET    /api/v1/academic-levels/:id    — get single level
 * POST   /api/v1/academic-levels        — create level
 * PATCH  /api/v1/academic-levels/:id    — update level
 * DELETE /api/v1/academic-levels/:id    — delete level
 *
 * All routes are tenant-scoped via X-Institution-Id header.
 * Authorization: requireIdentity + requireTenant + requireAuthorization + permissions.
 */
export async function academicLevelRoutes(app: FastifyInstance): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/academic-levels — list levels
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-levels",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const { academicProgramId } = listAcademicLevelsQuerySchema.parse(request.query) as { academicProgramId?: string };

      const levels = await academicLevelService.list(
        request.tenant.institution.id,
        academicProgramId,
      );

      const response = {
        academicLevels: levels.map((level) => ({
          id: level.id,
          institutionId: level.institutionId,
          academicProgramId: level.academicProgramId,
          sequence: level.sequence,
          name: level.name,
          description: level.description,
          status: level.status,
          createdAt: level.createdAt.toISOString(),
          updatedAt: level.updatedAt.toISOString(),
        })),
      };

      academicLevelListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/academic-levels/:id — get single level
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-levels/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const level = await academicLevelService.get(
        id,
        request.tenant.institution.id,
      );

      const response = {
        id: level.id,
        institutionId: level.institutionId,
        academicProgramId: level.academicProgramId,
        sequence: level.sequence,
        name: level.name,
        description: level.description,
        status: level.status,
        createdAt: level.createdAt.toISOString(),
        updatedAt: level.updatedAt.toISOString(),
      };

      academicLevelResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/academic-levels — create level
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/academic-levels",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createAcademicLevelRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const level = await academicLevelService.create({
        institution_id: request.tenant.institution.id,
        academic_program_id: body.academicProgramId,
        sequence: body.sequence,
        name: body.name,
        description: body.description,
        status: body.status,
      }, actor);

      const response = {
        id: level.id,
        institutionId: level.institutionId,
        academicProgramId: level.academicProgramId,
        sequence: level.sequence,
        name: level.name,
        description: level.description,
        status: level.status,
        createdAt: level.createdAt.toISOString(),
        updatedAt: level.updatedAt.toISOString(),
      };

      academicLevelResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/academic-levels/:id — update level
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/academic-levels/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateAcademicLevelRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const level = await academicLevelService.update(
        id,
        request.tenant.institution.id,
        {
          academic_program_id: body.academicProgramId,
          sequence: body.sequence,
          name: body.name,
          description: body.description,
          status: body.status,
        },
        actor,
      );

      const response = {
        id: level.id,
        institutionId: level.institutionId,
        academicProgramId: level.academicProgramId,
        sequence: level.sequence,
        name: level.name,
        description: level.description,
        status: level.status,
        createdAt: level.createdAt.toISOString(),
        updatedAt: level.updatedAt.toISOString(),
      };

      academicLevelResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/academic-levels/:id — delete level
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/academic-levels/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      await academicLevelService.delete(id, request.tenant.institution.id, actor);

      return reply.status(200).send({
        success: true,
        data: { deleted: true },
      });
    },
  );
}
