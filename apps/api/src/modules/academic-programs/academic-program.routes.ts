import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicProgramService } from "./academic-program.service.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import {
  createAcademicProgramRequestSchema,
  updateAcademicProgramRequestSchema,
  academicProgramResponseSchema,
  academicProgramListResponseSchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

function toResponse(record: {
  id: string;
  institutionId: string;
  code: string | null;
  name: string;
  description: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    institutionId: record.institutionId,
    code: record.code,
    name: record.name,
    description: record.description,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function academicProgramRoutes(app: FastifyInstance): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/academic-programs — list programs for institution
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-programs",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const programs = await academicProgramService.listAcademicPrograms(
        request.tenant.institution.id,
      );

      const response = {
        academicPrograms: programs.map(toResponse),
      };

      academicProgramListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/academic-programs/:id — get one program
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-programs/:id",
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

      const program = await academicProgramService.getAcademicProgram(
        id,
        request.tenant.institution.id,
      );

      const response = toResponse(program);

      academicProgramResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/academic-programs — create a program
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/academic-programs",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createAcademicProgramRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const program = await academicProgramService.createAcademicProgram(
        {
          code: body.code,
          name: body.name,
          description: body.description,
          status: body.status,
        },
        request.tenant.institution.id,
        actor,
      );

      const response = toResponse(program);

      academicProgramResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/academic-programs/:id — update a program
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/academic-programs/:id",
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
      const body = updateAcademicProgramRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const program = await academicProgramService.updateAcademicProgram(
        id,
        request.tenant.institution.id,
        {
          code: body.code,
          name: body.name,
          description: body.description,
          status: body.status,
        },
        actor,
      );

      const response = toResponse(program);

      academicProgramResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/academic-programs/:id — delete a program
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/academic-programs/:id",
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

      await academicProgramService.deleteAcademicProgram(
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
