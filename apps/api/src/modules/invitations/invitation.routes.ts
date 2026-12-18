import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { invitationService } from "./invitation.service.js";
import {
  createInvitationRequestSchema,
  createInvitationResponseSchema,
  invitationIdParamSchema,
  invitationListResponseSchema,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { toJsonSchemaForValidation } from "../../openapi/index.js";

/**
 * Invitation management routes — tenant-scoped.
 *
 * POST /api/v1/invitations         — create invitation (provisioning)
 * GET  /api/v1/invitations         — list invitations for institution
 * DELETE /api/v1/invitations/:id   — revoke invitation
 * POST /api/v1/invitations/:id/reissue — reissue invitation
 *
 * All routes are tenant-scoped via X-Institution-Id header.
 * Authorization: requireIdentity + requireTenant + requireAuthorization + permissions.
 */
export async function invitationRoutes(app: FastifyInstance): Promise<void> {
  // Invitation issuance is the tenant's privilege-granting mutation surface,
  // so it carries the MUTATION budget (per principal) on top of the global
  // per-address limiter. Placed last so the identity is resolved first.
  const mutation = app.applyRateLimitPolicy("MUTATION");

  // -------------------------------------------------------------------------
  // POST /api/v1/invitations — create invitation (provisioning)
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/invitations",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("users.manage"),
        requirePermission("memberships.manage"),
        mutation,
      ],
    },
    async (request, reply) => {
      const body = createInvitationRequestSchema.parse(request.body);

      const auditActor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const result = await invitationService.provisionUser(
        body,
        {
          applicationUserId: request.auth.user.applicationUserId,
          membershipId: request.tenant.membership.id,
          institutionId: request.tenant.institution.id,
        },
        request.authorization,
        auditActor,
      );

      const response = {
        user: result.user,
        membership: result.membership,
        invitation: {
          id: result.invitation.id,
          expiresAt: result.invitation.expiresAt.toISOString(),
          token: result.invitation.token,
        },
      };

      // Validate response shape
      createInvitationResponseSchema.parse(response);

      return reply.status(201).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/invitations — list invitations for institution
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/invitations",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("users.manage"),
      ],
    },
    async (request, reply) => {
      const invitations = await invitationService.listInvitations(
        request.tenant.institution.id,
      );

      const response = {
        invitations: invitations.map((inv) => ({
          id: inv.id,
          membershipId: inv.membershipId,
          user: {
            id: inv.user.id,
            email: inv.user.email,
            displayName: inv.user.displayName,
          },
          status: inv.status,
          expiresAt: inv.expiresAt.toISOString(),
          consumedAt: inv.consumedAt?.toISOString() ?? null,
          createdAt: inv.createdAt.toISOString(),
        })),
      };

      // Validate response shape
      invitationListResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /api/v1/invitations/:invitationId — revoke invitation
  // -------------------------------------------------------------------------
  app.delete(
    "/api/v1/invitations/:invitationId",
    {
      schema: { params: toJsonSchemaForValidation(invitationIdParamSchema) },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("users.manage"),
        requirePermission("memberships.manage"),
      ],
    },
    async (request, reply) => {
      const { invitationId } = request.params as { invitationId: string };

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      await invitationService.revokeInvitation(
        invitationId,
        request.tenant.institution.id,
        actor,
      );

      return reply.status(200).send({
        success: true,
        data: { revoked: true },
      });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/invitations/:invitationId/reissue — reissue invitation
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/invitations/:invitationId/reissue",
    {
      schema: { params: toJsonSchemaForValidation(invitationIdParamSchema) },
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("users.manage"),
        requirePermission("memberships.manage"),
        mutation,
      ],
    },
    async (request, reply) => {
      const { invitationId } = request.params as { invitationId: string };

      const actor: ActorContext = {
        institutionId: request.tenant.institution.id,
        actorMembershipId: request.tenant.membership.id,
        actorDisplayName: request.auth?.user?.displayName ?? null,
        actorRoles: request.authorization.roles,
      };

      const result = await invitationService.reissueInvitation(
        invitationId,
        request.tenant.institution.id,
        actor,
      );

      const response = {
        invitation: {
          id: result.id,
          token: result.token,
          expiresAt: result.expiresAt.toISOString(),
        },
      };

      return reply.status(200).send({ success: true, data: response });
    },
  );
}
