import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import { offeringEnrollmentService } from "./offering-enrollment.service.js";
import {
  createOfferingEnrollmentRequestSchema,
  updateOfferingEnrollmentRequestSchema,
  offeringEnrollmentResponseSchema,
  offeringEnrollmentListResponseSchema,
  listOfferingEnrollmentsQuerySchema,
} from "@education-template/shared";
import type { OfferingEnrollmentRecord } from "./offering-enrollment.repository.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

function toResponse(enrollment: OfferingEnrollmentRecord) {
  return {
    id: enrollment.id,
    institutionId: enrollment.institutionId,
    academicEnrollmentId: enrollment.academicEnrollmentId,
    institutionMembershipId: enrollment.institutionMembershipId,
    subjectOfferingId: enrollment.subjectOfferingId,
    status: enrollment.status,
    createdAt: enrollment.createdAt.toISOString(),
    updatedAt: enrollment.updatedAt.toISOString(),
  };
}

export async function offeringEnrollmentRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/offering-enrollments",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const query = listOfferingEnrollmentsQuerySchema.parse(request.query);

      const enrollments = await offeringEnrollmentService.listOfferingEnrollments(
        request.tenant.institution.id,
        query,
      );

      const response = {
        offeringEnrollments: enrollments.map(toResponse),
      };

      offeringEnrollmentListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.get(
    "/api/v1/offering-enrollments/:id",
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

      const enrollment = await offeringEnrollmentService.getOfferingEnrollment(
        id,
        request.tenant.institution.id,
      );

      const response = toResponse(enrollment);
      offeringEnrollmentResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.post(
    "/api/v1/offering-enrollments",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createOfferingEnrollmentRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const enrollment = await offeringEnrollmentService.createOfferingEnrollment(
        {
          academicEnrollmentId: body.academicEnrollmentId,
          subjectOfferingId: body.subjectOfferingId,
          status: body.status,
        },
        request.tenant.institution.id,
        actor,
      );

      const response = toResponse(enrollment);
      offeringEnrollmentResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  app.patch(
    "/api/v1/offering-enrollments/:id",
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
      const body = updateOfferingEnrollmentRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const enrollment = await offeringEnrollmentService.updateOfferingEnrollment(
        id,
        request.tenant.institution.id,
        { status: body.status },
        actor,
      );

      const response = toResponse(enrollment);
      offeringEnrollmentResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.delete(
    "/api/v1/offering-enrollments/:id",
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

      await offeringEnrollmentService.deleteOfferingEnrollment(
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
