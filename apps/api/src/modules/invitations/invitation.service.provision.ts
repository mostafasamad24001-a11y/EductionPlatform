import { invitationRepository } from "./invitation.repository.js";
import { issueInvitationToken } from "./invitation-token.js";
import type { CreateInvitationRequest } from "@education-template/shared";
import type { AuthorizationContext } from "../../authorization/authorization-context.js";
import {
  SelfProvisioningDeniedError,
  SystemRoleAssignmentForbiddenError,
  MembershipAlreadyExistsError,
} from "../../lib/errors/app-errors.js";
import { getDb } from "../../lib/db/database.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { invitationMetadata } from "../audit-logs/audit-log.metadata.js";

/**
 * Invitation provisioning — verify actor authority, resolve or create the
 * target user, create the invited membership with roles, and issue the
 * one-time invitation token.
 */
export async function provisionUser(
  request: CreateInvitationRequest,
  actorContext: {
    applicationUserId: string;
    membershipId: string;
    institutionId: string;
  },
  authorization: AuthorizationContext,
  auditActor: ActorContext,
): Promise<{
  user: { id: string; email: string; displayName: string | null; status: string };
  membership: { id: string; status: string };
  invitation: { id: string; token: string; expiresAt: Date };
}> {
  // 1. Verify actor has system admin role
  const isSystemAdmin = await invitationRepository.verifySystemAdminRole(
    actorContext.membershipId,
  );
  if (!isSystemAdmin) {
    throw new SystemRoleAssignmentForbiddenError();
  }

  // 2. Verify actor has required permissions (dual-permission gate)
  if (
    !authorization.permissions.has("users.manage") ||
    !authorization.permissions.has("memberships.manage")
  ) {
    throw new SystemRoleAssignmentForbiddenError();
  }

  // 3. Normalize email
  const normalizedEmail = request.email.toLowerCase().trim();

  // Steps 4-11 resolve/create the target user, validate, then persist the
  // invited membership, its roles, and the invitation — together with the audit
  // INSERT — on ONE transaction (Audit Log plan §11). The business commit and
  // the audit append are therefore atomic: a failed audit INSERT rolls back all
  // of the writes above, and no audit row survives a rejected business change.
  const outcome = await getDb().transaction(async (tx) => {
    // 4. Resolve or create target application user
    let targetUser = await invitationRepository.findUserByEmail(normalizedEmail, tx);
    let isNewUser = false;

    if (!targetUser) {
      // Create new application user
      const userId = await invitationRepository.createUser(
        normalizedEmail,
        request.displayName,
        tx,
      );
      targetUser = {
        id: userId,
        email: normalizedEmail,
        authUserId: null,
        status: "invited",
      };
      isNewUser = true;
    }

    // 5. Self-provisioning check
    if (targetUser.id === actorContext.applicationUserId) {
      throw new SelfProvisioningDeniedError();
    }

    // 6. Check for existing membership in this institution
    const existingMembership = await invitationRepository.findMembership(
      targetUser.id,
      actorContext.institutionId,
      tx,
    );
    if (existingMembership) {
      throw new MembershipAlreadyExistsError();
    }

    // 7. Resolve and validate requested system roles
    const resolvedRoles = await invitationRepository.findSystemRolesByKeys(
      request.roleKeys,
      tx,
    );
    const requestedKeySet = new Set(request.roleKeys.map((k) => k.toLowerCase()));
    const resolvedKeySet = new Set(resolvedRoles.map((r) => r.key.toLowerCase()));

    // All requested roles must be resolved as valid system roles
    for (const requestedKey of requestedKeySet) {
      if (!resolvedKeySet.has(requestedKey)) {
        throw new SystemRoleAssignmentForbiddenError();
      }
    }

    if (resolvedRoles.length === 0) {
      throw new SystemRoleAssignmentForbiddenError();
    }

    // 8. Create membership (status = invited)
    const membershipId = await invitationRepository.createMembership(
      targetUser.id,
      actorContext.institutionId,
      tx,
    );

    // 9. Assign roles to membership
    await invitationRepository.assignRoles(
      membershipId,
      resolvedRoles.map((r) => r.id),
      tx,
    );

    // 10. Generate invitation token
    const { rawToken, tokenHash, expiresAt } = issueInvitationToken();

    // 11. Create invitation record
    const invitation = await invitationRepository.create(
      {
        membership_id: membershipId,
        token_hash: tokenHash,
        status: "pending",
        expires_at: expiresAt,
        created_by_membership_id: actorContext.membershipId,
      },
      tx,
    );

    // 12. Append the audit event on the SAME transaction — never after commit.
    await appendAuditEvent(tx, auditActor, {
      action: "invitation.create",
      targetEntity: "invitation",
      targetEntityId: invitation.id,
      targetLabel: normalizedEmail,
      metadata: invitationMetadata(normalizedEmail),
    });

    return { targetUser, isNewUser, membershipId, invitation, rawToken, expiresAt };
  });

  return {
    user: {
      id: outcome.targetUser.id,
      email: outcome.targetUser.email,
      displayName: request.displayName ?? null,
      status: outcome.isNewUser ? "invited" : outcome.targetUser.status,
    },
    membership: {
      id: outcome.membershipId,
      status: "invited",
    },
    invitation: {
      id: outcome.invitation.id,
      token: outcome.rawToken,
      expiresAt: outcome.expiresAt,
    },
  };
}
