import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicYearService } from "./academic-year.service.js";
import { academicYearRolloverService } from "./academic-year-rollover.service.js";
import { NotFoundError } from "../../lib/errors/app-errors.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import {
  createAcademicYearRequestSchema,
  updateAcademicYearRequestSchema,
  academicYearResponseSchema,
  academicYearListResponseSchema,
  rolloverPreviewRequestSchema,
  rolloverPreviewResponseSchema,
  rolloverExecuteRequestSchema,
  rolloverExecuteResponseSchema,
  rolloverHistoryResponseSchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

export async function academicYearRoutes(app: FastifyInstance): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/academic-years — list academic years for institution
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-years",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const years = await academicYearService.listAcademicYears(
        request.tenant.institution.id,
      );

      const response = {
        academicYears: years.map((row) => ({
          id: row.id,
          institutionId: row.institutionId,
          name: row.name,
          startDate: row.startDate,
          endDate: row.endDate,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        })),
      };

      academicYearListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/academic-years/:id — get a single academic year
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-years/:id",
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

      const year = await academicYearService.getAcademicYear(
        id,
        request.tenant.institution.id,
      );

      const response = {
        id: year.id,
        institutionId: year.institutionId,
        name: year.name,
        startDate: year.startDate,
        endDate: year.endDate,
        status: year.status,
        createdAt: year.createdAt.toISOString(),
        updatedAt: year.updatedAt.toISOString(),
      };

      academicYearResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/academic-years — create an academic year
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/academic-years",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = createAcademicYearRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const result = await academicYearService.createAcademicYear(
        {
          name: body.name,
          start_date: body.startDate,
          end_date: body.endDate,
          status: body.status ?? "active",
        },
        request.tenant.institution.id,
        actor,
      );

      const response = {
        id: result.id,
        institutionId: result.institutionId,
        name: result.name,
        startDate: result.startDate,
        endDate: result.endDate,
        status: result.status,
        createdAt: result.createdAt.toISOString(),
        updatedAt: result.updatedAt.toISOString(),
      };

      academicYearResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/academic-years/:id — update an academic year
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/academic-years/:id",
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
      const body = updateAcademicYearRequestSchema.parse(request.body);

      const updateData: {
        name?: string;
        start_date?: string;
        end_date?: string;
        status?: "active" | "archived";
      } = {};

      if (body.name !== undefined) updateData.name = body.name;
      if (body.startDate !== undefined) updateData.start_date = body.startDate;
      if (body.endDate !== undefined) updateData.end_date = body.endDate;
      if (body.status !== undefined) updateData.status = body.status;

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const year = await academicYearService.updateAcademicYear(
        id,
        request.tenant.institution.id,
        updateData,
        actor,
      );

      const response = {
        id: year.id,
        institutionId: year.institutionId,
        name: year.name,
        startDate: year.startDate,
        endDate: year.endDate,
        status: year.status,
        createdAt: year.createdAt.toISOString(),
        updatedAt: year.updatedAt.toISOString(),
      };

      academicYearResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/academic-years/:id — delete an academic year
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/academic-years/:id",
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

      await academicYearService.deleteAcademicYear(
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

  // -------------------------------------------------------------------------
  // POST /api/v1/academic-years/rollover/preview — preview a rollover
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/academic-years/rollover/preview",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = rolloverPreviewRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const preview = await academicYearRolloverService.previewRollover(
        request.tenant.institution.id,
        body.sourceAcademicYearId,
        body.destinationAcademicYearId,
        actor,
      );

      const response = {
        sourceYear: preview.sourceYear,
        destinationYear: preview.destinationYear,
        cohortProgressions: preview.cohortProgressions,
        offeringCarryForwards: preview.offeringCarryForwards,
        termMappings: preview.termMappings,
        summary: preview.summary,
        warnings: preview.warnings,
        blockers: preview.blockers,
        previewHash: preview.previewHash,
      };

      rolloverPreviewResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/academic-years/rollover — execute a rollover
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/academic-years/rollover",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const body = rolloverExecuteRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const result = await academicYearRolloverService.executeRollover(
        request.tenant.institution.id,
        body.sourceAcademicYearId,
        body.destinationAcademicYearId,
        actor,
        body.previewHash,
      );

      const response = {
        rolloverId: result.rolloverId,
        status: result.status,
        summary: result.summary,
      };

      rolloverExecuteResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/academic-years/rollover/history — get rollover history
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-years/rollover/history",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const history = await academicYearRolloverService.getRolloverHistory(
        request.tenant.institution.id,
      );

      const response = {
        history: history.map((record) => ({
          id: record.id,
          sourceAcademicYearId: record.source_academic_year_id,
          destinationAcademicYearId: record.destination_academic_year_id,
          status: record.status,
          initiatedByUserId: record.initiated_by_user_id,
          startedAt: record.started_at.toISOString(),
          completedAt: record.completed_at?.toISOString() ?? null,
          summary: record.summary,
          error: record.error ?? null,
          createdAt: record.created_at.toISOString(),
        })),
      };

      rolloverHistoryResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/academic-years/current — get current academic year
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-years/current",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const year = await academicYearService.getCurrentAcademicYear(
        request.tenant.institution.id,
      );

      if (!year) {
        throw new NotFoundError(
          "No current academic year found",
          "NO_CURRENT_YEAR",
        );
      }

      const response = {
        id: year.id,
        institutionId: year.institution_id,
        name: year.name,
        startDate: year.start_date,
        endDate: year.end_date,
        status: year.status,
        lifecycleStatus: year.lifecycle_status,
        createdAt: year.created_at.toISOString(),
        updatedAt: year.updated_at.toISOString(),
      };

      academicYearResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/academic-terms/current — get current academic term
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/academic-terms/current",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const term = await academicYearService.getCurrentAcademicTerm(
        request.tenant.institution.id,
      );

      if (!term) {
        throw new NotFoundError(
          "No current academic term found",
          "NO_CURRENT_TERM",
        );
      }

      const response = {
        id: term.id,
        institutionId: term.institution_id,
        academicYearId: term.academic_year_id,
        sequence: term.sequence,
        name: term.name,
        startDate: term.start_date,
        endDate: term.end_date,
        status: term.status,
        createdAt: term.created_at.toISOString(),
        updatedAt: term.updated_at.toISOString(),
      };

      const { academicTermResponseSchema } = await import("@education-template/shared");
      academicTermResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );
}
