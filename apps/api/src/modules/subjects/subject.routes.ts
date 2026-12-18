import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { subjectService } from "./subject.service.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import {
  createSubjectRequestSchema,
  updateSubjectRequestSchema,
  subjectResponseSchema,
  subjectListResponseSchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

export async function subjectRoutes(app: FastifyInstance): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/subjects — list subjects for institution
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/subjects",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const subjects = await subjectService.list(
        request.tenant.institution.id,
      );

      const response = {
        subjects: subjects.map((s) => ({
          id: s.id,
          institutionId: s.institutionId,
          code: s.code,
          name: s.name,
          description: s.description,
          status: s.status,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        })),
      };

      subjectListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/subjects/:id — get subject by id
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/subjects/:id",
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

      const subject = await subjectService.get(
        id,
        request.tenant.institution.id,
      );

      const response = {
        id: subject.id,
        institutionId: subject.institutionId,
        code: subject.code,
        name: subject.name,
        description: subject.description,
        status: subject.status,
        createdAt: subject.createdAt.toISOString(),
        updatedAt: subject.updatedAt.toISOString(),
      };

      subjectResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/subjects — create subject
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/subjects",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createSubjectRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const subject = await subjectService.create(
        body,
        request.tenant.institution.id,
        actor,
      );

      const response = {
        id: subject.id,
        institutionId: subject.institutionId,
        code: subject.code,
        name: subject.name,
        description: subject.description,
        status: subject.status,
        createdAt: subject.createdAt.toISOString(),
        updatedAt: subject.updatedAt.toISOString(),
      };

      subjectResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/subjects/:id — update subject
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/subjects/:id",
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
      const body = updateSubjectRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const subject = await subjectService.update(
        id,
        request.tenant.institution.id,
        body,
        actor,
      );

      const response = {
        id: subject.id,
        institutionId: subject.institutionId,
        code: subject.code,
        name: subject.name,
        description: subject.description,
        status: subject.status,
        createdAt: subject.createdAt.toISOString(),
        updatedAt: subject.updatedAt.toISOString(),
      };

      subjectResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/subjects/:id — delete subject
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/subjects/:id",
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

      await subjectService.delete(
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
