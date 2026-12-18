import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { toJsonSchema, errorSchemas } from "../../openapi/index.js";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import {
  AuthorizationContextRequiredError,
  PermissionDeniedError,
} from "../../lib/errors/app-errors.js";
import { holidayResponseSchema } from "../holidays/holiday.validation.js";
import {
  CalendarReadModel,
  type CalendarReadScope,
} from "./calendar-read.service.js";

const MAX_RANGE_DAYS = 366;

const dateRangeQuerySchema = z
  .object({
    from: z.string().date(),
    to: z.string().date(),
  })
  .strict()
  .superRefine((range, ctx) => {
    if (range.from >= range.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "to must be after from",
      });
      return;
    }
    const from = new Date(`${range.from}T00:00:00.000Z`).getTime();
    const to = new Date(`${range.to}T00:00:00.000Z`).getTime();
    if ((to - from) / 86_400_000 > MAX_RANGE_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "Date range must not exceed 366 calendar days",
      });
    }
  });

const dayQuerySchema = z.object({ date: z.string().date() }).strict();

const unifiedCalendarEventSchema = z.object({
  id: z.string().guid(),
  title: z.string(),
  description: z.string().nullable(),
  start: z.string(),
  end: z.string(),
  mode: z.enum(["all_day", "timed"]),
  source: z.enum(["calendar", "timetable", "holiday"]),
  location: z.string().nullable().optional(),
});

const unifiedCalendarDaySchema = z.object({
  date: z.string().date(),
  events: z.array(unifiedCalendarEventSchema),
  holidays: z.array(holidayResponseSchema),
  isNonInstructional: z.boolean(),
});

async function requireCalendarReadPermission(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  if (!request.authorization) {
    throw new AuthorizationContextRequiredError();
  }
  const permissions = request.authorization.permissions;
  if (
    !permissions.has("academics.read") &&
    !permissions.has("timetable.read") &&
    !permissions.has("timetable.manage")
  ) {
    throw new PermissionDeniedError();
  }
}
function readScope(request: FastifyRequest): CalendarReadScope {
  if (!request.authorization || !request.tenant) {
    throw new AuthorizationContextRequiredError();
  }
  const permissions = request.authorization.permissions;
  return {
    membershipId: request.tenant.membership.id,
    canReadAcademicCalendar: permissions.has("academics.read"),
    canReadTimetable:
      permissions.has("timetable.read") ||
      permissions.has("timetable.manage"),
    canManageTimetable: permissions.has("timetable.manage"),
  };
}

const calendarReadPreHandler = [
  requireIdentity,
  requireTenant,
  requireAuthorization,
  requireCalendarReadPermission,
];

export async function calendarReadModelRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get(
    "/api/v1/calendar/read/model",
    {
      preHandler: calendarReadPreHandler,
      schema: {
        tags: ["Calendar"],
        summary: "Get unified calendar events",
        description:
          "Project institution calendar events visible to academics.read members, enrolled or assigned scheduled sessions visible through timetable.read, and institution holidays. Uses the bounded half-open civil-date range [from, to). Generic timed events use canonical UTC instants; timetable entries retain stored institution-local wall-clock values. Recurring sessions are already persisted as bounded occurrences. Assignments and assessments are not projected.",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(dateRangeQuerySchema),
        response: {
          200: toJsonSchema(
            z.object({
              success: z.literal(true),
              data: z.array(unifiedCalendarEventSchema),
            }),
          ),
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { from, to } = dateRangeQuerySchema.parse(request.query);
      const events = await CalendarReadModel.getUnifiedEvents(
        request.tenant.institution.id,
        from,
        to,
        readScope(request),
      );
      const data = z.array(unifiedCalendarEventSchema).parse(events);
      return reply.status(200).send({ success: true, data });
    },
  );

  app.get(
    "/api/v1/calendar/read/day",
    {
      preHandler: calendarReadPreHandler,
      schema: {
        tags: ["Calendar"],
        summary: "Get a unified calendar day",
        description:
          "Project one institution-local civil date from the same source-backed calendar, timetable, and holiday records.",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(dayQuerySchema),
        response: {
          200: toJsonSchema(
            z.object({
              success: z.literal(true),
              data: unifiedCalendarDaySchema,
            }),
          ),
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { date } = dayQuerySchema.parse(request.query);
      const day = await CalendarReadModel.getUnifiedDay(
        request.tenant.institution.id,
        date,
        readScope(request),
      );
      const data = unifiedCalendarDaySchema.parse(day);
      return reply.status(200).send({ success: true, data });
    },
  );
}
