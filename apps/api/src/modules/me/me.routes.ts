import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireIdentity } from "../../authorization/require-identity.js";
import { updateUserPreferredLanguage } from "./me-preferences.service.js";

const updatePreferencesSchema = z.object({
  preferredLanguage: z.enum(["en", "ar"]),
});

/**
 * /me route module — minimal authenticated proof endpoint.
 *
 * Returns identity-only information.
 * No memberships, roles, permissions, or institution data (Build 1.3B+).
 */
export async function meRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/me",
    { preHandler: [requireIdentity] },
    async (request, reply) => {
      const { user } = request.auth;

      return reply.status(200).send({
        success: true,
        data: {
          user: {
            id: user.applicationUserId,
            email: user.email,
            displayName: user.displayName,
            preferredLanguage: user.preferredLanguage,
            status: user.status,
          },
        },
      });
    },
  );

  app.patch(
    "/api/v1/me/preferences",
    { preHandler: [requireIdentity] },
    async (request, reply) => {
      const { user } = request.auth;
      const body = updatePreferencesSchema.parse(request.body);

      const result = await updateUserPreferredLanguage(
        user.applicationUserId,
        body.preferredLanguage,
      );

      return reply.status(200).send({
        success: true,
        data: { preferredLanguage: result.preferredLanguage },
      });
    },
  );
}
