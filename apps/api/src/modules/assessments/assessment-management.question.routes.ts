import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { manageBase } from "./assessment-management.route-base.js";
import { questionManagementService } from "./assessment-question.service.js";
import {
  assessmentParamsSchema,
  questionParamsSchema,
  choiceParamsSchema,
  createQuestionRequestSchema,
  patchQuestionRequestSchema,
  createChoiceRequestSchema,
  patchChoiceRequestSchema,
  reorderQuestionsRequestSchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

export async function registerAssessmentQuestionRoutes(app: FastifyInstance): Promise<void> {
  // ────────────────────────── Question CRUD ──────────────────────────

  // GET /api/v1/assessments/:assessmentId/questions
  app.get("/api/v1/assessments/:assessmentId/questions", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const result = await questionManagementService.listQuestions(institutionId, membershipId, permissions, params.assessmentId);
    return reply.status(200).send({ success: true, data: result });
  });

  // POST /api/v1/assessments/:assessmentId/questions
  app.post("/api/v1/assessments/:assessmentId/questions", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const body = createQuestionRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await questionManagementService.createQuestion(institutionId, membershipId, permissions, params.assessmentId, body, actor);
    return reply.status(201).send({ success: true, data: result });
  });

  // PATCH /api/v1/assessments/:assessmentId/questions/:questionId
  app.patch("/api/v1/assessments/:assessmentId/questions/:questionId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = questionParamsSchema.parse(request.params);
    const body = patchQuestionRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await questionManagementService.patchQuestion(institutionId, membershipId, permissions, params.assessmentId, params.questionId, body, actor);
    return reply.status(200).send({ success: true, data: result });
  });

  // DELETE /api/v1/assessments/:assessmentId/questions/:questionId
  app.delete("/api/v1/assessments/:assessmentId/questions/:questionId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = questionParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    await questionManagementService.deleteQuestion(institutionId, membershipId, permissions, params.assessmentId, params.questionId, actor);
    return reply.status(204).send();
  });

  // PATCH /api/v1/assessments/:assessmentId/questions/order
  app.patch("/api/v1/assessments/:assessmentId/questions/order", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = assessmentParamsSchema.parse(request.params);
    const body = reorderQuestionsRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await questionManagementService.reorderQuestions(institutionId, membershipId, permissions, params.assessmentId, body.questionIds, actor);
    return reply.status(200).send({ success: true, data: { questions: result } });
  });

  // ────────────────────────── Choice CRUD ──────────────────────────

  // POST /api/v1/assessments/:assessmentId/questions/:questionId/choices
  app.post("/api/v1/assessments/:assessmentId/questions/:questionId/choices", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = questionParamsSchema.parse(request.params);
    const body = createChoiceRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await questionManagementService.createChoice(institutionId, membershipId, permissions, params.assessmentId, params.questionId, body, actor);
    return reply.status(201).send({ success: true, data: result });
  });

  // PATCH /api/v1/assessments/:assessmentId/questions/:questionId/choices/:choiceId
  app.patch("/api/v1/assessments/:assessmentId/questions/:questionId/choices/:choiceId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = choiceParamsSchema.parse(request.params);
    const body = patchChoiceRequestSchema.parse(request.body);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const result = await questionManagementService.patchChoice(institutionId, membershipId, permissions, params.assessmentId, params.questionId, params.choiceId, body, actor);
    return reply.status(200).send({ success: true, data: result });
  });

  // DELETE /api/v1/assessments/:assessmentId/questions/:questionId/choices/:choiceId
  app.delete("/api/v1/assessments/:assessmentId/questions/:questionId/choices/:choiceId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = choiceParamsSchema.parse(request.params);
    const institutionId = request.tenant.institution.id;
    const membershipId = request.tenant.membership.id;
    const permissions = request.authorization.permissions as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;
    const actor: ActorContext = {
      institutionId,
      actorMembershipId: membershipId,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    await questionManagementService.deleteChoice(institutionId, membershipId, permissions, params.assessmentId, params.questionId, params.choiceId, actor);
    return reply.status(204).send();
  });
}
