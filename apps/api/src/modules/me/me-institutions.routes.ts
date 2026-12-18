import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { discoverInstitutions } from "./me-institutions.service.js";

/**
 * GET /api/v1/me/institutions — authenticated user's institution memberships.
 *
 * Authentication: requireIdentity ONLY (no tenant context).
 * Purpose: discover which institutions the user can select.
 * No X-Institution-Id required — this is identity-scoped.
 *
 * Response: { institutions: [...] } with selectable flag per institution.
 * No roles, permissions, or platform-admin data.
 */
export async function meInstitutionsRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/me/institutions",
    { preHandler: [requireIdentity] },
    async (request, reply) => {
      const { user } = request.auth;

      const institutions = await discoverInstitutions(user.applicationUserId);

      return reply.status(200).send({
        success: true,
        data: { institutions },
      });
    },
  );
}
