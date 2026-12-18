import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { findPlatformAdministratorByUserId } from "../../authorization/platform-admin-context.js";

/**
 * GET /api/v1/me/platform-authorization — platform admin status discovery.
 *
 * Pipeline: requireIdentity ONLY.
 *
 * Returns whether the currently authenticated user is an active platform administrator.
 * This is a discovery endpoint, NOT a protected platform resource.
 * It does NOT call requirePlatformAdmin and does NOT require tenant context.
 *
 * Response:
 * - active platform admin row → { isPlatformAdmin: true }
 * - no platform admin row → { isPlatformAdmin: false }
 * - revoked platform admin row → { isPlatformAdmin: false }
 *
 * No platform administrator row IDs, timestamps, or audit metadata are exposed.
 */
export async function mePlatformAuthorizationRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get(
    "/api/v1/me/platform-authorization",
    { preHandler: [requireIdentity] },
    async (request, reply) => {
      const { user } = request.auth;

      const row = await findPlatformAdministratorByUserId(
        user.applicationUserId,
      );

      const isPlatformAdmin = row !== null && row.status === "active";

      return reply.status(200).send({
        success: true,
        data: {
          isPlatformAdmin,
        },
      });
    },
  );
}