import type { FastifyInstance } from "fastify";
import { assignmentOfferingDiscoveryQuerySchema, assignmentOfferingDiscoveryResponseSchema } from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { resolveAssignmentAccessPolicy } from "./assignment-policy.js";
import { assignmentManagementService } from "./assignment-management.service.js";

export async function assignmentDiscoveryRoutes(app: FastifyInstance) {
  app.get("/api/v1/assignments/discovery/offerings", { preHandler: [requireIdentity, requireTenant,
    requireAuthorization, requirePermission("assignments.manage")] }, async (request, reply) => {
    const query = assignmentOfferingDiscoveryQuerySchema.parse(request.query);
    const policy = resolveAssignmentAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await assignmentManagementService.discovery(request.tenant.institution.id, policy, query);
    assignmentOfferingDiscoveryResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });
}
