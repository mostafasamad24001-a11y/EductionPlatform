import type { FastifyInstance } from "fastify";
import { assignmentParamsSchema, listMyAssignmentsQuerySchema, listMyAssignmentsResponseSchema,
  studentAssignmentDetailResponseSchema, updateOwnAssignmentSubmissionRequestSchema,
  updateOwnAssignmentSubmissionResponseSchema } from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { assignmentStudentService } from "./assignment-student.service.js";
import { assignmentSubmissionService } from "./assignment-submission.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

export async function assignmentStudentRoutes(app: FastifyInstance) {
  const read = [requireIdentity, requireTenant, requireAuthorization, requirePermission("assignments.read")] as const;
  app.get("/api/v1/me/assignments", { preHandler: [...read] }, async (request, reply) => {
    const query = listMyAssignmentsQuerySchema.parse(request.query);
    const response = await assignmentStudentService.list(request.tenant.institution.id, request.tenant.membership.id, query);
    listMyAssignmentsResponseSchema.parse(response); return reply.status(200).send({ success: true, data: response });
  });
  app.get("/api/v1/me/assignments/:assignmentId", { preHandler: [...read] }, async (request, reply) => {
    const { assignmentId } = assignmentParamsSchema.parse(request.params);
    const response = await assignmentStudentService.get(request.tenant.institution.id, assignmentId, request.tenant.membership.id);
    studentAssignmentDetailResponseSchema.parse(response); return reply.status(200).send({ success: true, data: response });
  });
  app.put("/api/v1/me/assignments/:assignmentId/submission", { preHandler: [...read,
    requirePermission("assignments.submit")] }, async (request, reply) => {
    const { assignmentId } = assignmentParamsSchema.parse(request.params);
    const input = updateOwnAssignmentSubmissionRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await assignmentSubmissionService.put(request.tenant.institution.id, assignmentId,
      request.tenant.membership.id, input, actor);
    updateOwnAssignmentSubmissionResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });
}
