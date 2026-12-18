import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicEnrollmentService } from "./academic-enrollment.service.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import {
  createAcademicEnrollmentRequestSchema,
  updateAcademicEnrollmentRequestSchema,
  academicEnrollmentResponseSchema,
  academicEnrollmentListResponseSchema,
  listAcademicEnrollmentsQuerySchema,
} from "@education-template/shared";
import type { AcademicEnrollmentRecord } from "./academic-enrollment.repository.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

function toResponse(enrollment: AcademicEnrollmentRecord) {
  return {
    id: enrollment.id,
    institutionId: enrollment.institutionId,
    institutionMembershipId: enrollment.institutionMembershipId,
    academicCohortId: enrollment.academicCohortId,
    status: enrollment.status,
    createdAt: enrollment.createdAt.toISOString(),
    updatedAt: enrollment.updatedAt.toISOString(),
  };
}

export async function academicEnrollmentRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/academic-enrollments",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const query = listAcademicEnrollmentsQuerySchema.parse(request.query);

      const enrollments = await academicEnrollmentService.listAcademicEnrollments(
        request.tenant.institution.id,
        query,
      );

      const response = {
        academicEnrollments: enrollments.map(toResponse),
      };

      academicEnrollmentListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.get(
    "/api/v1/academic-enrollments/:id",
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

      const enrollment = await academicEnrollmentService.getAcademicEnrollment(
        id,
        request.tenant.institution.id,
      );

      const response = toResponse(enrollment);
      academicEnrollmentResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.post(
    "/api/v1/academic-enrollments",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createAcademicEnrollmentRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const enrollment = await academicEnrollmentService.createAcademicEnrollment(
        {
          institutionMembershipId: body.institutionMembershipId,
          academicCohortId: body.academicCohortId,
          status: body.status,
        },
        request.tenant.institution.id,
        actor,
      );

      const response = toResponse(enrollment);
      academicEnrollmentResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  app.patch(
    "/api/v1/academic-enrollments/:id",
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
      const body = updateAcademicEnrollmentRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const enrollment = await academicEnrollmentService.updateAcademicEnrollment(
        id,
        request.tenant.institution.id,
        { status: body.status },
        actor,
      );

      const response = toResponse(enrollment);
      academicEnrollmentResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.delete(
    "/api/v1/academic-enrollments/:id",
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

      await academicEnrollmentService.deleteAcademicEnrollment(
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
