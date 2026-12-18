import type { FastifyInstance } from "fastify";
import { requireSupabaseIdentity } from "../../identity/require-supabase-identity.js";
import { invitationService } from "../invitations/invitation.service.js";
import {
  activateAccountRequestSchema,
  activateAccountResponseSchema,
} from "@education-template/shared";

/**
 * Account activation routes — pre-link identity verification.
 *
 * POST /api/v1/account/activate — activate account using invitation token
 *
 * Uses requireSupabaseIdentity (NOT requireIdentity) because the user
 * may not yet have an application_users record linked to their Supabase auth.
 *
 * No tenant context required — the invitation token determines the target membership.
 */
export async function accountRoutes(app: FastifyInstance): Promise<void> {
  const authSensitive = app.applyRateLimitPolicy("AUTH_SENSITIVE");

  // -------------------------------------------------------------------------
  // POST /api/v1/account/activate — activate account with invitation token
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/account/activate",
    {
      // This pre-link endpoint performs signature verification and invitation
      // lookups. Charge the IP budget before crypto/database work; the global
      // limiter remains an independent baseline.
      preHandler: [authSensitive, requireSupabaseIdentity],
    },
    async (request, reply) => {
      const body = activateAccountRequestSchema.parse(request.body);

      const result = await invitationService.activateAccount(
        body.token,
        request.supabaseIdentity.authUserId,
        request.supabaseIdentity.email,
      );

      const response = {
        user: result.user,
        membership: result.membership,
      };

      // Validate response shape
      activateAccountResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );
}
