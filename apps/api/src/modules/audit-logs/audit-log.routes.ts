import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import {
  auditLogListResponseSchema,
  auditLogEntrySchema,
  listAuditLogsQuerySchema,
  auditLogIdParamsSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { listAuditLogs, getAuditLogById } from "./audit-log.service.js";

const handlers = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("audit.read"),
] as const;

export async function auditLogRoutes(app: FastifyInstance) {
  app.get(
    "/api/v1/audit-logs",
    { preHandler: [...handlers] },
    async (request, reply) => {
      const query = listAuditLogsQuerySchema.parse(request.query);
      // from > to is an invalid range — canonical 400 VALIDATION_ERROR via the
      // central ZodError handler. Never silently swapped, never empty-result.
      if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
        throw new ZodError([
          {
            code: "custom",
            path: ["from"],
            message: '"from" must be earlier than or equal to "to"',
          },
        ]);
      }
      const result = await listAuditLogs(
        request.tenant.institution.id,
        {
          action: query.action,
          targetEntity: query.resourceType,
          actorMembershipId: query.actorMembershipId,
          from: query.from,
          to: query.to,
          limit: query.limit,
          cursor: query.cursor,
        },
      );
      auditLogListResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data: result });
    },
  );

  app.get(
    "/api/v1/audit-logs/:auditLogId",
    { preHandler: [...handlers] },
    async (request, reply) => {
      const params = auditLogIdParamsSchema.parse(request.params);
      const entry = await getAuditLogById(
        request.tenant.institution.id,
        params.auditLogId,
      );
      auditLogEntrySchema.parse(entry);
      return reply.status(200).send({ success: true, data: entry });
    },
  );
}
