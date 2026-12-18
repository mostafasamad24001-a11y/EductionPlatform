import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import {
  listStudentGradesQuerySchema,
  studentGradesListResponseSchema,
  subjectOfferingParamsSchema,
} from "@education-template/shared";
import { getStudentGradebook, listStudentGradesService } from "./grade-gradebook.service.js";

const base = [requireIdentity, requireTenant, requireAuthorization, requirePermission("grades.read_own")] as const;

/** Student-facing grades — identity-scoped (read_own), never member-scoped. */
export async function gradeStudentRoutes(app: FastifyInstance): Promise<void> {
  // 1. GET /api/v1/me/grades — own grade overview across offerings
  app.get("/api/v1/me/grades", {
    preHandler: [...base],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const query = listStudentGradesQuerySchema.parse(request.query);
    const data = await listStudentGradesService(
      request.tenant.institution.id,
      request.tenant.membership.id,
      query,
    );
    studentGradesListResponseSchema.parse(data);
    return reply.status(200).send({ success: true, data });
  });

  // 2. GET /api/v1/me/grades/:subjectOfferingId — own gradebook detail
  app.get("/api/v1/me/grades/:subjectOfferingId", {
    preHandler: [...base],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = subjectOfferingParamsSchema.parse(request.params);
    const data = await getStudentGradebook(
      request.tenant.institution.id,
      request.tenant.membership.id,
      params.subjectOfferingId,
    );
    return reply.status(200).send({ success: true, data });
  });
}
