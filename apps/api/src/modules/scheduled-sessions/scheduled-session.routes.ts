import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { academicIdParamsJsonSchema } from "../../lib/academic-id-params.js";
import { scheduledSessionService } from "./scheduled-session.service.js";
import {
  createScheduledSessionRequestSchema,
  updateScheduledSessionRequestSchema,
  listScheduledSessionsQuerySchema,
  scheduledSessionResponseSchema,
  scheduledSessionListResponseSchema,
} from "@education-template/shared";
import type { EnrichedScheduledSession } from "./scheduled-session.repository.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

function toResponse(session: EnrichedScheduledSession) {
  return {
    id: session.id,
    institutionId: session.institutionId,
    subjectOfferingId: session.subjectOfferingId,
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    roomId: session.roomId,
    room: session.room,
    sessionTypeId: session.sessionTypeId,
    sessionType: session.sessionType,
    location: session.location,
    notes: session.notes,
    status: session.status,
    subject: session.subject,
    cohort: session.cohort,
    term: session.term,
    academicYear: session.academicYear,
    teachers: session.teachers,
    recurrenceOrigin: session.recurrenceOrigin,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };
}

export async function scheduledSessionRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/v1/scheduled-sessions
  app.get(
    "/api/v1/scheduled-sessions",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("timetable.read"),
      ],
    },
    async (request, reply) => {
      const query = listScheduledSessionsQuerySchema.parse(request.query);

      const hasManagePermission =
        request.authorization?.permissions.has("timetable.manage") ?? false;

      const { sessions, hasMore } = await scheduledSessionService.listScheduledSessions(
        request.tenant.institution.id,
        query,
        request.tenant.membership.id,
        hasManagePermission,
      );

      const response = {
        scheduledSessions: sessions.map(toResponse),
        limit: query.limit,
        offset: query.offset,
        hasMore,
      };

      scheduledSessionListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // GET /api/v1/scheduled-sessions/:id
  app.get(
    "/api/v1/scheduled-sessions/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("timetable.read"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const hasManagePermission =
        request.authorization?.permissions.has("timetable.manage") ?? false;

      const session = await scheduledSessionService.getScheduledSession(
        id,
        request.tenant.institution.id,
        request.tenant.membership.id,
        hasManagePermission,
      );

      const response = toResponse(session);
      scheduledSessionResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // POST /api/v1/scheduled-sessions
  app.post(
    "/api/v1/scheduled-sessions",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("timetable.manage"),
      ],
    },
    async (request, reply) => {
      const body = createScheduledSessionRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const session = await scheduledSessionService.createScheduledSession(
        {
          subjectOfferingId: body.subjectOfferingId,
          date: body.date,
          startTime: body.startTime,
          endTime: body.endTime,
          teacherMembershipIds: body.teacherMembershipIds,
          location: body.location,
          notes: body.notes,
          roomId: body.roomId,
          sessionTypeId: body.sessionTypeId,
        },
        request.tenant.institution.id,
        actor,
      );

      const response = toResponse(session);
      scheduledSessionResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // PATCH /api/v1/scheduled-sessions/:id
  app.patch(
    "/api/v1/scheduled-sessions/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("timetable.manage"),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateScheduledSessionRequestSchema.parse(request.body);

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const session = await scheduledSessionService.updateScheduledSession(
        id,
        request.tenant.institution.id,
        {
          date: body.date,
          startTime: body.startTime,
          endTime: body.endTime,
          teacherMembershipIds: body.teacherMembershipIds,
          location: body.location,
          notes: body.notes,
          status: body.status,
          roomId: body.roomId,
          sessionTypeId: body.sessionTypeId,
        },
        actor,
      );

      const response = toResponse(session);
      scheduledSessionResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // DELETE /api/v1/scheduled-sessions/:id
  app.delete(
    "/api/v1/scheduled-sessions/:id",
    {
      schema: { params: academicIdParamsJsonSchema() },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("timetable.manage"),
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

      await scheduledSessionService.deleteScheduledSession(
        id,
        request.tenant.institution.id,
        actor,
      );

      return reply.status(204).send();
    },
  );
}
