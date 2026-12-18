import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { errorSchemas, toJsonSchema, toJsonSchemaForValidation } from "../../openapi/index.js";
import {
  createHolidayRequestSchema,
  holidayRangeQuerySchema,
  holidayResponseSchema,
} from "./holiday.validation.js";
import { HolidayService } from "./holiday.service.js";

export async function holidayRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/holidays",
    {
      preHandler: [requireIdentity, requireTenant, requireAuthorization],
      schema: {
        tags: ["Calendar"],
        summary: "List institution holidays",
        description:
          "List source-backed holidays overlapping the bounded half-open civil-date window [from, to). Any active institution member may read holidays.",
        security: [{ bearerAuth: [] }],
        querystring: toJsonSchema(holidayRangeQuerySchema),
        response: {
          200: toJsonSchema(
            z.object({
              success: z.literal(true),
              data: z.array(holidayResponseSchema),
            }),
          ),
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { from, to } = holidayRangeQuerySchema.parse(request.query);
      const holidays = await HolidayService.listHolidays(
        request.tenant.institution.id,
        from,
        to,
      );
      return reply.status(200).send({ success: true, data: holidays });
    },
  );

  app.get(
    "/api/v1/holidays/:id",
    {
      preHandler: [requireIdentity, requireTenant, requireAuthorization],
      schema: {
        tags: ["Calendar"],
        summary: "Get an institution holiday",
        description:
          "Retrieve a holiday by UUID within the active institution context.",
        security: [{ bearerAuth: [] }],
        params: toJsonSchema(z.object({ id: z.string().guid() })),
        response: {
          200: toJsonSchema(
            z.object({
              success: z.literal(true),
              data: holidayResponseSchema,
            }),
          ),
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const holiday = await HolidayService.getHoliday(
        request.tenant.institution.id,
        id,
      );
      return reply.status(200).send({ success: true, data: holiday });
    },
  );

  app.post(
    "/api/v1/holidays",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
      schema: {
        tags: ["Calendar"],
        summary: "Create an institution holiday",
        description:
          "Create a DATE-only inclusive holiday range. Optional academic year and term references must belong to this institution and contain the dates. Creating a holiday does not cancel or reschedule timetable sessions.",
        security: [{ bearerAuth: [] }],
        body: toJsonSchemaForValidation(createHolidayRequestSchema),
        response: {
          201: toJsonSchema(
            z.object({
              success: z.literal(true),
              data: holidayResponseSchema,
            }),
          ),
          400: errorSchemas.ApiError,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          404: errorSchemas.ApiError,
          409: errorSchemas.ApiError,
        },
      },
    },
    async (request, reply) => {
      const body = createHolidayRequestSchema.parse(request.body);
      const holiday = await HolidayService.createHoliday(body, {
        tenant: {
          institution: { id: request.tenant.institution.id },
          membership: { id: request.tenant.membership.id },
        },
      });
      return reply.status(201).send({ success: true, data: holiday });
    },
  );
}
