import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";

/**
 * GET /api/v1/me/authorization — tenant-scoped authorization context.
 *
 * Pipeline: requireIdentity → requireTenant → requireAuthorization
 *
 * Returns the resolved roles and permissions for the current
 * authenticated user's membership in the selected institution.
 *
 * This endpoint does NOT perform a second authorization resolution.
 * It serializes the already-resolved AuthorizationContext from the
 * validated request pipeline.
 *
 * No requirePermission() — the endpoint returns the context itself.
 * A user with zero relevant UI permissions still receives an
 * empty/resolved authorization set.
 */
export async function meAuthorizationRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/me/authorization",
    { preHandler: [requireIdentity, requireTenant, requireAuthorization] },
    async (request, reply) => {
      const { institution, membership } = request.tenant;
      const { roles, permissions } = request.authorization;

      return reply.status(200).send({
        success: true,
        data: {
          institutionId: institution.id,
          membershipId: membership.id,
          roles: Array.from(roles),
          permissions: Array.from(permissions),
          enabledFeatures: institution.enabledFeatures,
        },
      });
    },
  );
}
