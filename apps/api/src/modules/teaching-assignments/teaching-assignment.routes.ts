import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import { teachingAssignmentService } from "./teaching-assignment.service.js";
import {
  createTeachingAssignmentRequestSchema,
  teachingAssignmentResponseSchema,
  teachingAssignmentListResponseSchema,
  listTeachingAssignmentsQuerySchema,
} from "@education-template/shared";
import type { TeachingAssignmentRecord } from "./teaching-assignment.repository.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

function toResponse(assignment: TeachingAssignmentRecord) {
  return {
    id: assignment.id,
    institutionId: assignment.institutionId,
    institutionMembershipId: assignment.institutionMembershipId,
    subjectOfferingId: assignment.subjectOfferingId,
    createdAt: assignment.createdAt.toISOString(),
    updatedAt: assignment.updatedAt.toISOString(),
  };
}

export async function teachingAssignmentRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/teaching-assignments",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const query = listTeachingAssignmentsQuerySchema.parse(request.query);

      const assignments = await teachingAssignmentService.listTeachingAssignments(
        request.tenant.institution.id,
        query,
      );

      const response = {
        teachingAssignments: assignments.map(toResponse),
      };

      teachingAssignmentListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.get(
    "/api/v1/teaching-assignments/:id",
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

      const assignment = await teachingAssignmentService.getTeachingAssignment(
        id,
        request.tenant.institution.id,
      );

      const response = toResponse(assignment);
      teachingAssignmentResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.post(
    "/api/v1/teaching-assignments",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createTeachingAssignmentRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const assignment = await teachingAssignmentService.createTeachingAssignment(
        {
          institutionMembershipId: body.institutionMembershipId,
          subjectOfferingId: body.subjectOfferingId,
        },
        request.tenant.institution.id,
        actor,
      );

      const response = toResponse(assignment);
      teachingAssignmentResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  app.delete(
    "/api/v1/teaching-assignments/:id",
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

      await teachingAssignmentService.deleteTeachingAssignment(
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
