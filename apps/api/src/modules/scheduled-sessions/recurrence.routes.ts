import type { FastifyInstance } from "fastify";
import {
  createRecurrenceRequestSchema, createRecurrenceResponseSchema,
  listRecurrenceRulesQuerySchema, previewRecurrenceRequestSchema,
  recurrencePreviewResponseSchema, recurrenceRuleDetailSchema,
  recurrenceRuleIdParamsSchema, recurrenceRuleListResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { canonicalizeRecurrence } from "./recurrence-canonical.js";
import { recurrenceService } from "./recurrence.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

const manage = [requireIdentity, requireTenant, requireAuthorization, requirePermission("timetable.manage")];

export async function recurrenceRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/scheduled-session-recurrence-rules", { preHandler: manage }, async (request, reply) => {
    const query = listRecurrenceRulesQuerySchema.parse(request.query);
    const result = await recurrenceService.list(request.tenant.institution.id, query.limit, query.offset);
    const response = { ...result, limit: query.limit, offset: query.offset };
    recurrenceRuleListResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.get("/api/v1/scheduled-session-recurrence-rules/:id", { preHandler: manage }, async (request, reply) => {
    const { id } = recurrenceRuleIdParamsSchema.parse(request.params);
    const response = await recurrenceService.detail(request.tenant.institution.id, id);
    recurrenceRuleDetailSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.post("/api/v1/scheduled-session-recurrence-rules/preview", { preHandler: manage }, async (request, reply) => {
    const body = previewRecurrenceRequestSchema.parse(request.body);
    const response = await recurrenceService.preview(request.tenant.institution.id, canonicalizeRecurrence(body));
    recurrencePreviewResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.post("/api/v1/scheduled-session-recurrence-rules", { preHandler: manage }, async (request, reply) => {
    const body = createRecurrenceRequestSchema.parse(request.body);
    const { idempotencyKey, ...definition } = body;
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await recurrenceService.create(request.tenant.institution.id, idempotencyKey, canonicalizeRecurrence(definition), actor);
    createRecurrenceResponseSchema.parse(response);
    return reply.status(response.idempotentReplay ? 200 : 201).send({ success: true, data: response });
  });
}
