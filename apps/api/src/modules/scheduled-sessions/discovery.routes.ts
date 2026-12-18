import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { discoveryService } from "./discovery.service.js";
import {
  offeringDiscoveryQuerySchema,
  offeringDiscoveryResponseSchema,
  teacherEligibilityQuerySchema,
  teacherBrowseQuerySchema,
  teacherBrowseResponseSchema,
  teacherEligibilityResponseSchema,
} from "@education-template/shared";

const subjectOfferingIdParamSchema = z.object({
  subjectOfferingId: z.string().guid(),
});

/**
 * Discovery routes — offering + teacher selection for timetable management.
 *
 * Both endpoints are timetable.manage-only and are intentionally independent
 * of any academics.read/manage permission. institutionId comes only from the
 * tenant context (never from a query/body param).
 *
 * Manager endpoints:
 *   GET /api/v1/scheduled-sessions/discovery/offerings
 *   GET /api/v1/scheduled-sessions/discovery/offerings/:subjectOfferingId/teachers
 *
 * The teacher endpoint supports TWO mutually-exclusive query modes branched on
 * the RAW query object:
 *   - presence of `membershipIds`  → EXACT eligibility resolution
 *   - otherwise                    → BROWSE/search
 * A malformed `membershipIds` (non-UUID, >10, mixed with q/limit/offset) fails
 * the exact branch validation and is NEVER a browse fallback (400).
 */
export async function discoveryRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/v1/scheduled-sessions/discovery/offerings
  app.get(
    "/api/v1/scheduled-sessions/discovery/offerings",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("timetable.manage"),
      ],
    },
    async (request, reply) => {
      const query = offeringDiscoveryQuerySchema.parse(request.query);

      const result = await discoveryService.discoverOfferings(
        request.tenant.institution.id,
        query,
      );

      const response = {
        offerings: result.offerings,
        limit: result.limit,
        offset: result.offset,
        hasMore: result.hasMore,
      };
      offeringDiscoveryResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // GET /api/v1/scheduled-sessions/discovery/offerings/:subjectOfferingId/teachers
  app.get(
    "/api/v1/scheduled-sessions/discovery/offerings/:subjectOfferingId/teachers",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("timetable.manage"),
      ],
    },
    async (request, reply) => {
      const params = subjectOfferingIdParamSchema.parse(request.params);

      // Branch on the RAW query object — before applying any browse defaults.
      const rawQuery = request.query as Record<string, unknown>;
      const hasMembershipIds = Object.prototype.hasOwnProperty.call(
        rawQuery,
        "membershipIds",
      );

      if (hasMembershipIds) {
        const query = teacherEligibilityQuerySchema.parse(request.query);
        const teachers = await discoveryService.resolveEligibleTeachers(
          request.tenant.institution.id,
          params.subjectOfferingId,
          query.membershipIds,
        );
        const response = { teachers };
        teacherEligibilityResponseSchema.parse(response);
        return reply.status(200).send({ success: true, data: response });
      }

      const query = teacherBrowseQuerySchema.parse(request.query);
      const result = await discoveryService.browseTeachers(
        request.tenant.institution.id,
        params.subjectOfferingId,
        query,
      );

      const response = {
        teachers: result.teachers,
        limit: result.limit,
        offset: result.offset,
        hasMore: result.hasMore,
      };
      teacherBrowseResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );
}
