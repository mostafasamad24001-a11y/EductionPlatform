import type { FastifyInstance } from "fastify";
import {
  listStudentOfferingsQuerySchema,
  studentOfferingsResponseSchema,
  listStudentContentQuerySchema,
  studentContentListResponseSchema,
  subjectOfferingIdParamsSchema,
  contentItemIdParamsSchema,
  studentContentItemDetailSchema,
  contentDownloadResponseSchema,
} from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { requireFeature } from "../../authorization/feature-gate.js";
import { contentStudentReadService } from "./content-read.service.js";

const read = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requirePermission("content.read"),
  requireFeature("content"),
] as const;

export async function contentStudentRoutes(app: FastifyInstance) {
  // Minting a signed download reference costs a capability signature and a
  // storage existence check, so downloads carry the EXPENSIVE budget in
  // addition to the global per-address limiter. Appended after the auth
  // chain so the budget is charged per principal.
  const expensive = app.applyRateLimitPolicy("EXPENSIVE");
  app.get("/api/v1/content/student/offerings", { preHandler: [...read] }, async (request, reply) => {
    const query = listStudentOfferingsQuerySchema.parse(request.query);
    const response = await contentStudentReadService.listOfferings(
      request.tenant.institution.id,
      request.tenant.membership.id,
      query,
    );
    studentOfferingsResponseSchema.parse(response);
    return reply
      .header("Cache-Control", "private, no-store, max-age=0")
      .header("Pragma", "no-cache")
      .status(200)
      .send({ success: true, data: response });
  });

  app.get("/api/v1/content/student/offerings/:subjectOfferingId/items", { preHandler: [...read] }, async (request, reply) => {
    const { subjectOfferingId } = subjectOfferingIdParamsSchema.parse(request.params);
    const query = listStudentContentQuerySchema.parse(request.query);
    const response = await contentStudentReadService.listItems(
      request.tenant.institution.id,
      subjectOfferingId,
      request.tenant.membership.id,
      query,
    );
    studentContentListResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.get("/api/v1/content/student/items/:contentItemId", { preHandler: [...read] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    const response = await contentStudentReadService.getDetail(
      request.tenant.institution.id,
      contentItemId,
      request.tenant.membership.id,
    );
    studentContentItemDetailSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.get("/api/v1/content/student/items/:contentItemId/download", { preHandler: [...read, expensive] }, async (request, reply) => {
    const { contentItemId } = contentItemIdParamsSchema.parse(request.params);
    const response = await contentStudentReadService.download(
      request.tenant.institution.id,
      contentItemId,
      request.tenant.membership.id,
    );
    contentDownloadResponseSchema.parse(response);
    return reply
      .header("Cache-Control", "private, no-store, max-age=0")
      .header("Pragma", "no-cache")
      .status(200)
      .send({ success: true, data: response });
  });
}
