import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { subjectOfferingService } from "./subject-offering.service.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import {
  createSubjectOfferingRequestSchema,
  updateSubjectOfferingRequestSchema,
  subjectOfferingResponseSchema,
  subjectOfferingListResponseSchema,
  listSubjectOfferingsQuerySchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Subject offering management routes — tenant-scoped.
 *
 * GET    /api/v1/subject-offerings         — list subject offerings
 * GET    /api/v1/subject-offerings/:id      — get subject offering
 * POST   /api/v1/subject-offerings         — create subject offering
 * PATCH  /api/v1/subject-offerings/:id      — update subject offering
 * DELETE /api/v1/subject-offerings/:id      — delete subject offering
 *
 * All routes are tenant-scoped via X-Institution-Id header.
 * Authorization: requireIdentity + requireTenant + requireAuthorization + permissions.
 */
export async function subjectOfferingRoutes(app: FastifyInstance): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/subject-offerings — list subject offerings
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/subject-offerings",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const { academicTermId, academicCohortId } = listSubjectOfferingsQuerySchema.parse(request.query) as {
        academicTermId?: string;
        academicCohortId?: string;
      };

      const offerings = await subjectOfferingService.list(
        request.tenant.institution.id,
        { academicTermId, academicCohortId },
      );

      const response = {
        subjectOfferings: offerings.map((offering) => ({
          id: offering.id,
          institutionId: offering.institutionId,
          subjectId: offering.subjectId,
          academicTermId: offering.academicTermId,
          academicCohortId: offering.academicCohortId,
          status: offering.status,
          createdAt: offering.createdAt.toISOString(),
          updatedAt: offering.updatedAt.toISOString(),
        })),
      };

      subjectOfferingListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/subject-offerings/:id — get subject offering
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/subject-offerings/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const offering = await subjectOfferingService.get(
        id,
        request.tenant.institution.id,
      );

      const response = {
        id: offering.id,
        institutionId: offering.institutionId,
        subjectId: offering.subjectId,
        academicTermId: offering.academicTermId,
        academicCohortId: offering.academicCohortId,
        status: offering.status,
        createdAt: offering.createdAt.toISOString(),
        updatedAt: offering.updatedAt.toISOString(),
      };

      subjectOfferingResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/subject-offerings — create subject offering
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/subject-offerings",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createSubjectOfferingRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const offering = await subjectOfferingService.create({
        institution_id: request.tenant.institution.id,
        subject_id: body.subjectId,
        academic_term_id: body.academicTermId,
        academic_cohort_id: body.academicCohortId,
        status: body.status ?? "active",
      }, actor);

      const response = {
        id: offering.id,
        institutionId: offering.institutionId,
        subjectId: offering.subjectId,
        academicTermId: offering.academicTermId,
        academicCohortId: offering.academicCohortId,
        status: offering.status,
        createdAt: offering.createdAt.toISOString(),
        updatedAt: offering.updatedAt.toISOString(),
      };

      subjectOfferingResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/subject-offerings/:id — update subject offering
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/subject-offerings/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateSubjectOfferingRequestSchema.parse(request.body);

      const data: Record<string, string> = {};
      if (body.subjectId !== undefined) data.subject_id = body.subjectId;
      if (body.academicTermId !== undefined) data.academic_term_id = body.academicTermId;
      if (body.academicCohortId !== undefined) data.academic_cohort_id = body.academicCohortId;
      if (body.status !== undefined) data.status = body.status;

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const offering = await subjectOfferingService.update(
        id,
        request.tenant.institution.id,
        data,
        actor,
      );

      const response = {
        id: offering.id,
        institutionId: offering.institutionId,
        subjectId: offering.subjectId,
        academicTermId: offering.academicTermId,
        academicCohortId: offering.academicCohortId,
        status: offering.status,
        createdAt: offering.createdAt.toISOString(),
        updatedAt: offering.updatedAt.toISOString(),
      };

      subjectOfferingResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/subject-offerings/:id — delete subject offering
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/subject-offerings/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      await subjectOfferingService.delete(
        id,
        request.tenant.institution.id,
        actor,
      );

      return reply.status(200).send({
        success: true,
        data: { deleted: true },
      });
    },
  );
}
