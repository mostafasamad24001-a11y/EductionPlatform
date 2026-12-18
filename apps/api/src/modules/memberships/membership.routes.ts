import type { FastifyInstance } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { membershipIdentityService } from "./membership-identity.service.js";
import {
  resolveMembershipIdentitiesRequestSchema,
  listMembershipCandidatesQuerySchema,
  resolveMembershipIdentitiesResponseSchema,
  listMembershipCandidatesResponseSchema,
} from "@education-template/shared";
import type { ResolvedIdentityRecord, CandidateIdentityRecord } from "./membership-identity.repository.js";

function toIdentityResponse(identity: ResolvedIdentityRecord) {
  return {
    membershipId: identity.membershipId,
    displayName: identity.displayName,
    avatarUrl: identity.avatarUrl,
  };
}

function toCandidateResponse(identity: CandidateIdentityRecord) {
  return {
    membershipId: identity.membershipId,
    displayName: identity.displayName,
    email: identity.email,
    avatarUrl: identity.avatarUrl,
    role: identity.role,
    status: identity.status,
  };
}

export async function membershipRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/api/v1/memberships/resolve",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.read"),
      ],
    },
    async (request, reply) => {
      const body = resolveMembershipIdentitiesRequestSchema.parse(request.body);

      const identities = await membershipIdentityService.resolveIdentities(
        body.membershipIds,
        request.tenant.institution.id,
      );

      const response = {
        identities: identities.map(toIdentityResponse),
      };

      resolveMembershipIdentitiesResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );

  app.get(
    "/api/v1/memberships/candidates",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission("academics.manage"),
      ],
    },
    async (request, reply) => {
      const query = listMembershipCandidatesQuerySchema.parse(request.query);

      const { candidates, total } = await membershipIdentityService.findCandidateMemberships(
        request.tenant.institution.id,
        query,
      );

      const hasMore = query.offset + candidates.length < total;

      const response = {
        candidates: candidates.map(toCandidateResponse),
        total,
        hasMore,
      };

      listMembershipCandidatesResponseSchema.parse(response);

      return reply.status(200).send({ success: true, data: response });
    },
  );
}
