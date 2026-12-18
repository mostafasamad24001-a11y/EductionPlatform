import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { attemptService } from "./assessment-attempt.service.js";
import { assessmentManagementService } from "./assessment-management.service.js";
import {
  listStudentAssessmentsQuerySchema,
  assessmentParamsSchema,
  assessmentIdForAttemptParamsSchema,
  attemptIdOnlyParamsSchema,
  saveAnswersRequestSchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

const base = [requireIdentity, requireTenant, requireAuthorization] as const;
const readBase = [...base, requirePermission("assessments.read")] as const;
const takeBase = [...base, requirePermission("assessments.read"), requirePermission("assessments.take")] as const;

export async function assessmentStudentRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/v1/me/assessments
  app.get("/api/v1/me/assessments", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const query = listStudentAssessmentsQuerySchema.parse(request.query);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const result = await assessmentManagementService.listStudentAssessments(institutionId, membershipId, query);
    return reply.status(200).send({ success: true, data: result });
  });

  // GET /api/v1/me/assessments/:assessmentId
  app.get("/api/v1/me/assessments/:assessmentId", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const result = await assessmentManagementService.getStudentDetail(institutionId, membershipId, params.assessmentId);
    return reply.status(200).send({ success: true, data: result });
  });

  // POST /api/v1/me/assessments/:assessmentId/attempts
  app.post("/api/v1/me/assessments/:assessmentId/attempts", {
    preHandler: [...takeBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const now = new Date();
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await attemptService.start(institutionId, membershipId, params.assessmentId, now, actor);
    return reply.status(201).send({ success: true, data: result });
  });

  // GET /api/v1/me/attempts/:attemptId
  app.get("/api/v1/me/attempts/:attemptId", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = attemptIdOnlyParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const now = new Date();
    const result = await attemptService.get(institutionId, membershipId, params.attemptId, now);
    return reply.status(200).send({ success: true, data: result });
  });

  // PUT /api/v1/me/attempts/:attemptId/answers
  app.put("/api/v1/me/attempts/:attemptId/answers", {
    preHandler: [...takeBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = attemptIdOnlyParamsSchema.parse(request.params);
    const body = saveAnswersRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const now = new Date();
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await attemptService.saveAnswers(institutionId, membershipId, params.attemptId, body, now, actor);
    return reply.status(200).send({ success: true, data: result });
  });

  // POST /api/v1/me/attempts/:attemptId/submit
  app.post("/api/v1/me/attempts/:attemptId/submit", {
    preHandler: [...takeBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = attemptIdOnlyParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const now = new Date();
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await attemptService.submit(institutionId, membershipId, params.attemptId, now, actor);
    return reply.status(200).send({ success: true, data: result });
  });

  // GET /api/v1/me/assessments/:assessmentId/attempts
  app.get("/api/v1/me/assessments/:assessmentId/attempts", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentIdForAttemptParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const result = await attemptService.listOwnHistory(institutionId, membershipId, params.assessmentId);
    return reply.status(200).send({ success: true, data: { assessmentId: params.assessmentId, attempts: result } });
  });
}