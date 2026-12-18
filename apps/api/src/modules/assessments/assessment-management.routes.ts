import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { manageBase } from "./assessment-management.route-base.js";
import { assessmentManagementService } from "./assessment-management.service.js";
import { attemptService } from "./assessment-attempt.service.js";
import { registerAssessmentQuestionRoutes } from "./assessment-management.question.routes.js";
import {
  listManagerAssessmentsQuerySchema,
  assessmentOfferingDiscoveryQuerySchema,
  assessmentParamsSchema,
  createAssessmentRequestSchema,
  patchAssessmentRequestSchema,
  attemptParamsSchema,
  listManagerAttemptRosterQuerySchema,
  managerAttemptRosterResponseSchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

export async function assessmentManagementRoutes(app: FastifyInstance): Promise<void> {
  // ────────────────────────── Assessment CRUD ──────────────────────────

  // GET /api/v1/assessments
  app.get("/api/v1/assessments", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const query = listManagerAssessmentsQuerySchema.parse(request.query);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const result = await assessmentManagementService.list(institutionId, membershipId, permissions, query);
    return reply.status(200).send({ success: true, data: result });
  });

  // GET /api/v1/assessments/discovery/offerings
  app.get("/api/v1/assessments/discovery/offerings", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const query = assessmentOfferingDiscoveryQuerySchema.parse(request.query);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const result = await assessmentManagementService.discovery(institutionId, membershipId, permissions, query);
    return reply.status(200).send({ success: true, data: result });
  });

  // GET /api/v1/assessments/:assessmentId
  app.get("/api/v1/assessments/:assessmentId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const result = await assessmentManagementService.getDetail(institutionId, membershipId, permissions, params.assessmentId);
    return reply.status(200).send({ success: true, data: result });
  });

  // POST /api/v1/assessments
  app.post("/api/v1/assessments", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const body = createAssessmentRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await assessmentManagementService.create(institutionId, membershipId, permissions, body, actor);
    return reply.status(201).send({ success: true, data: result });
  });

  // PATCH /api/v1/assessments/:assessmentId
  app.patch("/api/v1/assessments/:assessmentId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const body = patchAssessmentRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await assessmentManagementService.patch(institutionId, membershipId, permissions, params.assessmentId, body, actor);
    return reply.status(200).send({ success: true, data: result });
  });

  // DELETE /api/v1/assessments/:assessmentId
  app.delete("/api/v1/assessments/:assessmentId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    await assessmentManagementService.delete(institutionId, membershipId, permissions, params.assessmentId, actor);
    return reply.status(204).send();
  });

  await registerAssessmentQuestionRoutes(app);

  // ────────────────────────── Attempt Roster ──────────────────────────

  // GET /api/v1/assessments/:assessmentId/attempts
  app.get("/api/v1/assessments/:assessmentId/attempts", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const query = listManagerAttemptRosterQuerySchema.parse(request.query);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const result = await attemptService.listRoster(institutionId, membershipId, permissions, params.assessmentId, query.limit, query.offset);
    const response = managerAttemptRosterResponseSchema.parse({
      entries: result.rows.map((r) => ({
        studentIdentity: {
          membershipId: r.membership_id,
          displayName: r.display_name ?? null,
          avatarUrl: r.avatar_url ?? null,
        },
        attempt: {
          id: r.id,
          attemptNumber: r.attempt_number,
          status: r.status,
          startedAt: r.started_at?.toISOString?.() ?? r.started_at,
          expiresAt: r.expires_at ? (r.expires_at?.toISOString?.() ?? r.expires_at) : null,
          submittedAt: r.submitted_at ? (r.submitted_at?.toISOString?.() ?? r.submitted_at) : null,
          score: r.score !== null ? Number(r.score) : null,
          maxScore: r.max_score !== null ? Number(r.max_score) : null,
          percentage:
            r.score !== null && r.max_score !== null
              ? Math.round((Number(r.score) / Number(r.max_score)) * 10000) / 100
              : null,
        },
      })),
      limit: query.limit,
      offset: query.offset,
      hasMore: result.hasMore,
    });
    return reply.status(200).send({ success: true, data: response });
  });

  // GET /api/v1/assessments/:assessmentId/attempts/:attemptId
  app.get("/api/v1/assessments/:assessmentId/attempts/:attemptId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = attemptParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const result = await attemptService.getManagerAttemptDetail(institutionId, membershipId, permissions, params.assessmentId, params.attemptId);
    return reply.status(200).send({ success: true, data: result });
  });
}
