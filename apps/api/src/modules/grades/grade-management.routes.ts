import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import {
  listManagerGradesQuerySchema,
  listManagerRosterQuerySchema,
  subjectOfferingParamsSchema,
  gradeItemParamsSchema,
  gradeEntryParamsSchema,
  createGradeItemRequestSchema,
  patchGradeItemRequestSchema,
  gradeSyncRequestSchema,
  saveSingleGradeRequestSchema,
  bulkSaveGradeRequestSchema,
  listGradeHistoryQuerySchema,
} from "@education-template/shared";
import { createGradeItem } from "./grade-item.create.service.js";
import { deleteGradeItem, patchGradeItem } from "./grade-item.lifecycle.service.js";
import { saveBulkGradeEntries, saveSingleGradeEntry } from "./grade-entry.service.js";
import { syncGradeItemEntries } from "./grade-sync.service.js";
import {
  getManagerGradebook,
  getManagerGradeItem,
  listManagerOfferingsService,
} from "./grade-gradebook.service.js";
import { listGradeItemHistory } from "./grade-history.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

const base = [requireIdentity, requireTenant, requireAuthorization] as const;
const readBase = [...base, requirePermission("grades.read_authorized")] as const;
const manageBase = [...base, requirePermission("grades.manage")] as const;

type GradesPermissions = ReadonlySet<"grades.read_authorized" | "grades.manage" | "academics.manage" | "academics.read">;

export async function gradeManagementRoutes(app: FastifyInstance): Promise<void> {
  // 3. GET /api/v1/grades/offerings — manager grade-offering discovery
  app.get("/api/v1/grades/offerings", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const query = listManagerGradesQuerySchema.parse(request.query);
    const data = await listManagerOfferingsService(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      query,
    );
    return reply.status(200).send({ success: true, data });
  });

  // 4. GET /api/v1/grades/offerings/:subjectOfferingId — manager gradebook detail + roster
  app.get("/api/v1/grades/offerings/:subjectOfferingId", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = subjectOfferingParamsSchema.parse(request.params);
    const query = listManagerRosterQuerySchema.parse(request.query);
    const data = await getManagerGradebook(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.subjectOfferingId,
      query,
    );
    return reply.status(200).send({ success: true, data });
  });

  // 5. POST /api/v1/grades/offerings/:subjectOfferingId/items — create grade item
  app.post("/api/v1/grades/offerings/:subjectOfferingId/items", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = subjectOfferingParamsSchema.parse(request.params);
    const body = createGradeItemRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = await createGradeItem(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.subjectOfferingId,
      body,
      actor,
    );
    return reply.status(201).send({ success: true, data });
  });

  // 6. GET /api/v1/grades/items/:gradeItemId — single grade item detail
  app.get("/api/v1/grades/items/:gradeItemId", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = gradeItemParamsSchema.parse(request.params);
    const data = await getManagerGradeItem(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.gradeItemId,
    );
    return reply.status(200).send({ success: true, data });
  });

  // 7. PATCH /api/v1/grades/items/:gradeItemId — rename / status transition
  app.patch("/api/v1/grades/items/:gradeItemId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = gradeItemParamsSchema.parse(request.params);
    const body = patchGradeItemRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = await patchGradeItem(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.gradeItemId,
      body,
      actor,
    );
    return reply.status(200).send({ success: true, data });
  });

  // 8. DELETE /api/v1/grades/items/:gradeItemId
  app.delete("/api/v1/grades/items/:gradeItemId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = gradeItemParamsSchema.parse(request.params);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    await deleteGradeItem(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.gradeItemId,
      actor,
    );
    return reply.status(204).send();
  });

  // 9. POST /api/v1/grades/items/:gradeItemId/sync-from-assessment
  app.post("/api/v1/grades/items/:gradeItemId/sync-from-assessment", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = gradeItemParamsSchema.parse(request.params);
    gradeSyncRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = await syncGradeItemEntries(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.gradeItemId,
      actor,
    );
    return reply.status(200).send({ success: true, data });
  });

  // 10. PUT /api/v1/grades/items/:gradeItemId/entries — bulk save
  app.put("/api/v1/grades/items/:gradeItemId/entries", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = gradeItemParamsSchema.parse(request.params);
    const body = bulkSaveGradeRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = await saveBulkGradeEntries(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.gradeItemId,
      body,
      actor,
    );
    return reply.status(200).send({ success: true, data });
  });

  // 11. PATCH /api/v1/grades/items/:gradeItemId/entries/:offeringEnrollmentId
  app.patch("/api/v1/grades/items/:gradeItemId/entries/:offeringEnrollmentId", {
    preHandler: [...manageBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = gradeEntryParamsSchema.parse(request.params);
    const body = saveSingleGradeRequestSchema.parse(request.body);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const data = await saveSingleGradeEntry(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.gradeItemId,
      params.offeringEnrollmentId,
      body,
      actor,
    );
    return reply.status(200).send({ success: true, data });
  });

  // 12. GET /api/v1/grades/items/:gradeItemId/history — audit trail
  app.get("/api/v1/grades/items/:gradeItemId/history", {
    preHandler: [...readBase],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const params = gradeItemParamsSchema.parse(request.params);
    const query = listGradeHistoryQuerySchema.parse(request.query);
    const data = await listGradeItemHistory(
      request.tenant.institution.id,
      request.tenant.membership.id,
      request.authorization.permissions as GradesPermissions,
      params.gradeItemId,
      query,
    );
    return reply.status(200).send({ success: true, data });
  });
}