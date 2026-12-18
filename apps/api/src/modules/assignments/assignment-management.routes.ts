import type { FastifyInstance } from "fastify";
import { assignmentParamsSchema, assignmentSubmissionRosterQuerySchema,
  assignmentSubmissionRosterResponseSchema, createAssignmentRequestSchema,
  listAssignmentsQuerySchema, listAssignmentsResponseSchema, managerAssignmentDetailResponseSchema,
  patchAssignmentRequestSchema } from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { resolveAssignmentAccessPolicy } from "./assignment-policy.js";
import { assignmentManagementService } from "./assignment-management.service.js";
import { assignmentSubmissionService } from "./assignment-submission.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

const handlers = [requireIdentity, requireTenant, requireAuthorization, requirePermission("assignments.manage")] as const;
export async function assignmentManagementRoutes(app: FastifyInstance) {
  app.get("/api/v1/assignments", { preHandler: [...handlers] }, async (request, reply) => {
    const query = listAssignmentsQuerySchema.parse(request.query);
    const policy = resolveAssignmentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await assignmentManagementService.list(request.tenant.institution.id, policy, query);
    listAssignmentsResponseSchema.parse(response); return reply.status(200).send({ success: true, data: response });
  });
  app.get("/api/v1/assignments/:assignmentId", { preHandler: [...handlers] }, async (request, reply) => {
    const { assignmentId } = assignmentParamsSchema.parse(request.params);
    const policy = resolveAssignmentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await assignmentManagementService.get(request.tenant.institution.id, assignmentId, policy);
    managerAssignmentDetailResponseSchema.parse(response); return reply.status(200).send({ success: true, data: response });
  });
  app.post("/api/v1/assignments", { preHandler: [...handlers] }, async (request, reply) => {
    const input = createAssignmentRequestSchema.parse(request.body);
    const policy = resolveAssignmentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await assignmentManagementService.create(request.tenant.institution.id, policy, input, actor);
    managerAssignmentDetailResponseSchema.parse(response); return reply.status(201).send({ success: true, data: response });
  });
  app.patch("/api/v1/assignments/:assignmentId", { preHandler: [...handlers] }, async (request, reply) => {
    const { assignmentId } = assignmentParamsSchema.parse(request.params); const input = patchAssignmentRequestSchema.parse(request.body);
    const policy = resolveAssignmentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await assignmentManagementService.patch(request.tenant.institution.id, assignmentId, policy, input, actor);
    managerAssignmentDetailResponseSchema.parse(response); return reply.status(200).send({ success: true, data: response });
  });
  app.delete("/api/v1/assignments/:assignmentId", { preHandler: [...handlers] }, async (request, reply) => {
    const { assignmentId } = assignmentParamsSchema.parse(request.params);
    const policy = resolveAssignmentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    await assignmentManagementService.remove(request.tenant.institution.id, assignmentId, policy, actor);
    return reply.status(204).send();
  });
  app.get("/api/v1/assignments/:assignmentId/submissions", { preHandler: [...handlers] }, async (request, reply) => {
    const { assignmentId } = assignmentParamsSchema.parse(request.params);
    const query = assignmentSubmissionRosterQuerySchema.parse(request.query);
    const policy = resolveAssignmentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await assignmentSubmissionService.roster(request.tenant.institution.id, assignmentId, policy, query);
    assignmentSubmissionRosterResponseSchema.parse(response); return reply.status(200).send({ success: true, data: response });
  });
}
