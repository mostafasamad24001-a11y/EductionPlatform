import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicTermService } from "./academic-term.service.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import {
  createAcademicTermRequestSchema,
  updateAcademicTermRequestSchema,
  academicTermResponseSchema,
  academicTermListResponseSchema,
  listAcademicTermsQuerySchema,
} from "@education-template/shared";
import type { AcademicTermRecord } from "./academic-term.repository.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

function toTermResponse(term: AcademicTermRecord) {
  return {
    id: term.id,
    institutionId: term.institutionId,
    academicYearId: term.academicYearId,
    sequence: term.sequence,
    name: term.name,
    startDate: term.startDate,
    endDate: term.endDate,
    status: term.status,
    createdAt: term.createdAt.toISOString(),
    updatedAt: term.updatedAt.toISOString(),
  };
}

export async function academicTermRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/academic-terms",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const { academicYearId } = listAcademicTermsQuerySchema.parse(request.query) as { academicYearId?: string };

      const terms = await academicTermService.listAcademicTerms(
        request.tenant.institution.id,
        academicYearId,
      );

      const response = {
        academicTerms: terms.map(toTermResponse),
      };

      academicTermListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.get(
    "/api/v1/academic-terms/:id",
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

      const term = await academicTermService.getAcademicTerm(
        id,
        request.tenant.institution.id,
      );

      const response = toTermResponse(term);

      academicTermResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.post(
    "/api/v1/academic-terms",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createAcademicTermRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const term = await academicTermService.createAcademicTerm(
        {
          academicYearId: body.academicYearId,
          sequence: body.sequence,
          name: body.name,
          startDate: body.startDate,
          endDate: body.endDate,
          status: body.status,
        },
        request.tenant.institution.id,
        actor,
      );

      const response = toTermResponse(term);

      academicTermResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  app.patch(
    "/api/v1/academic-terms/:id",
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
      const body = updateAcademicTermRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const term = await academicTermService.updateAcademicTerm(
        id,
        request.tenant.institution.id,
        {
          academicYearId: body.academicYearId,
          sequence: body.sequence,
          name: body.name,
          startDate: body.startDate,
          endDate: body.endDate,
          status: body.status,
        },
        actor,
      );

      const response = toTermResponse(term);

      academicTermResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.delete(
    "/api/v1/academic-terms/:id",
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

      await academicTermService.deleteAcademicTerm(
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
