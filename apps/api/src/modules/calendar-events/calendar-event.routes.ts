import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { calendarEventService } from "./calendar-event.service.js";
import {
  createCalendarEventRequestSchema,
  updateCalendarEventRequestSchema,
  listCalendarEventsQuerySchema,
  calendarEventResponseSchema,
  calendarEventListResponseSchema,
  calendarEventDeleteResponseSchema,
  type CalendarEventResponse,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import type { CalendarEventRecord } from "./calendar-event.repository.js";
import { toJsonSchema, toJsonSchemaForValidation, errorSchemas } from "../../openapi/index.js";

/**
 * Generic institution calendar event routes — tenant-scoped
 * (Phase 4 Prompt 4).
 *
 * GET    /api/v1/calendar-events        — list events in a bounded [from, to)
 * GET    /api/v1/calendar-events/:id    — get event by ID
 * POST   /api/v1/calendar-events        — create event
 * PATCH  /api/v1/calendar-events/:id    — update event
 * DELETE /api/v1/calendar-events/:id    — delete event
 *
 * Reads require `academics.read`; writes require `academics.manage`.
 * All routes are tenant-scoped via X-Institution-Id header.
 * There is deliberately no fetch-all list endpoint: every read is a
 * bounded institution-local [from, to) overlap window (max 366 days).
 */

/** Map a stored record to the wire contract (canonical values, no re-tz). */
function toResponse(event: CalendarEventRecord): CalendarEventResponse {
  return {
    id: event.id,
    institutionId: event.institutionId,
    title: event.title,
    description: event.description,
    location: event.location,
    eventType: event.eventType,
    temporalMode: event.temporalMode,
    allDayStartDate: event.allDayStartDate,
    allDayEndDate: event.allDayEndDate,
    startsAt: event.startsAt ? event.startsAt.toISOString() : null,
    endsAt: event.endsAt ? event.endsAt.toISOString() : null,
    academicYearId: event.academicYearId,
    termId: event.termId,
    createdByMembershipId: event.createdByMembershipId,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

function actorContext(request: {
  tenant: { institution: { id: string }; membership: { id: string } };
  auth?: { user?: { displayName?: string | null } | null } | null;
  authorization: { roles: readonly string[] };
}): ActorContext {
  return {
    institutionId: request.tenant.institution.id,
    actorMembershipId: request.tenant.membership.id,
    actorDisplayName: request.auth?.user?.displayName ?? null,
    actorRoles: request.authorization.roles,
  };
}

export async function calendarEventRoutes(
  app: FastifyInstance,
): Promise<void> {
  // -------------------------------------------------------------------------
  // GET /api/v1/calendar-events — list events in a bounded [from, to) window
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/calendar-events",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "List calendar events",
        description:
          "List generic institution calendar events overlapping the half-open institution-local window [from, to). The window is bounded to 366 days; there is no fetch-all variant. Timed events are returned as canonical UTC instants alongside the effective institution timezone.",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(listCalendarEventsQuerySchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(calendarEventListResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const query = listCalendarEventsQuerySchema.parse(request.query);

      const result = await calendarEventService.listCalendarEvents(
        request.tenant.institution.id,
        {
          from: query.from,
          to: query.to,
          eventType: query.eventType,
          academicYearId: query.academicYearId,
          termId: query.termId,
        },
      );

      const response = {
        calendarEvents: result.events.map(toResponse),
        from: result.from,
        to: result.to,
        institutionTimezone: result.institutionTimezone,
      };

      calendarEventListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/calendar-events/:id — get event by ID
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/calendar-events/:id",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Get calendar event by ID",
        description:
          "Retrieve a single generic institution calendar event by its UUID.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(z.object({ id: z.string().guid() })),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(calendarEventResponseSchema),
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const event = await calendarEventService.getCalendarEvent(
        id,
        request.tenant.institution.id,
      );

      const response = toResponse(event);
      calendarEventResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/calendar-events — create event
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/calendar-events",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Create calendar event",
        description:
          "Create a generic institution calendar event. The payload is a mode-discriminated union: all_day events carry inclusive civil dates (YYYY-MM-DD, never shifted through UTC); timed events carry institution-local wall clock that the server converts to canonical UTC instants using the institution IANA timezone.",
        security: [{ bearerAuth: [] }],
        body: toJsonSchemaForValidation(createCalendarEventRequestSchema),
        response: {
          201: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(calendarEventResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const body = createCalendarEventRequestSchema.parse(request.body);

      const input =
        body.temporalMode === "all_day"
          ? {
              title: body.title,
              description: body.description ?? null,
              location: body.location ?? null,
              eventType: body.eventType,
              academicYearId: body.academicYearId ?? null,
              termId: body.termId ?? null,
              temporal: {
                temporalMode: "all_day" as const,
                allDayStartDate: body.allDayStartDate,
                allDayEndDate: body.allDayEndDate,
                startDate: null,
                startTime: null,
                endDate: null,
                endTime: null,
              },
            }
          : {
              title: body.title,
              description: body.description ?? null,
              location: body.location ?? null,
              eventType: body.eventType,
              academicYearId: body.academicYearId ?? null,
              termId: body.termId ?? null,
              temporal: {
                temporalMode: "timed" as const,
                allDayStartDate: null,
                allDayEndDate: null,
                startDate: body.startDate,
                startTime: body.startTime,
                endDate: body.endDate,
                endTime: body.endTime,
              },
            };

      const event = await calendarEventService.createCalendarEvent(
        input,
        request.tenant.institution.id,
        actorContext(request),
      );

      const response = toResponse(event);
      calendarEventResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /api/v1/calendar-events/:id — update event
  // -------------------------------------------------------------------------
  app.patch(
    "/api/v1/calendar-events/:id",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Update calendar event",
        description:
          "Update a generic institution calendar event. Temporal changes are complete replacements: switching between all_day and timed requires the full field set for the target mode; the server never infers unsafe conversions from partial input.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(z.object({ id: z.string().guid() })),
        body: toJsonSchema(updateCalendarEventRequestSchema),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(calendarEventResponseSchema),
            },
          },
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateCalendarEventRequestSchema.parse(request.body);

      let temporal: CalendarEventServiceTemporal | undefined;
      if (body.temporal) {
        temporal =
          body.temporal.temporalMode === "all_day"
            ? {
                temporalMode: "all_day" as const,
                allDayStartDate: body.temporal.allDayStartDate,
                allDayEndDate: body.temporal.allDayEndDate,
                startDate: null,
                startTime: null,
                endDate: null,
                endTime: null,
              }
            : {
                temporalMode: "timed" as const,
                allDayStartDate: null,
                allDayEndDate: null,
                startDate: body.temporal.startDate,
                startTime: body.temporal.startTime,
                endDate: body.temporal.endDate,
                endTime: body.temporal.endTime,
              };
      }

      const event = await calendarEventService.updateCalendarEvent(
        id,
        request.tenant.institution.id,
        {
          title: body.title,
          description: body.description,
          location: body.location,
          eventType: body.eventType,
          academicYearId: body.academicYearId,
          termId: body.termId,
          temporal,
        },
        actorContext(request),
      );

      const response = toResponse(event);
      calendarEventResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/calendar-events/:id — delete event
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/calendar-events/:id",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
      schema: {
        tags: ["Academics"],
        summary: "Delete calendar event",
        description:
          "Delete a generic institution calendar event. Events associated with a closed academic year are historical and cannot be deleted.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(z.object({ id: z.string().guid() })),
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: toJsonSchema(calendarEventDeleteResponseSchema),
            },
          },
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      await calendarEventService.deleteCalendarEvent(
        id,
        request.tenant.institution.id,
        actorContext(request),
      );

      return reply.status(200).send({
        success: true,
        data: { deleted: true },
      });
    },
  );
}

/** Local alias for the temporal replacement payload passed to the service. */
type CalendarEventServiceTemporal = NonNullable<
  Parameters<typeof calendarEventService.updateCalendarEvent>[2]["temporal"]
>;
