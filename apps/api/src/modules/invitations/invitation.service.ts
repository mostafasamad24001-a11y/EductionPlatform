import { invitationRepository } from "./invitation.repository.js";
import { hashInvitationToken, issueInvitationToken } from "./invitation-token.js";
import {
  InvitationInvalidError,
  InvitationExpiredError,
  InvitationAlreadyConsumedError,
  InvitationRevokedError,
  InvitationEmailMismatchError,
  AccountAlreadyLinkedError,
  AccountLinkConflictError,
  AccountSuspendedError,
  AccountDeactivatedError,
  MembershipNotInvitedError,
} from "../../lib/errors/app-errors.js";
import { getDb } from "../../lib/db/database.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { invitationMetadata } from "../audit-logs/audit-log.metadata.js";
import { provisionUser } from "./invitation.service.provision.js";

/**
 * Invitation service â€” business logic for invitation lifecycle.
 *
 * Responsibilities ONLY:
 * - Provisioning validation (permissions, role authority, self-provisioning)
 *   → delegated to ./invitation.service.provision.js
 * - Invitation revocation and reissue
 * - Account activation (first-link and already-linked)
 *
 * Does NOT:
 * - Handle HTTP concerns (use routes)
 * - Generate tokens directly (use invitation-token.ts)
 * - Query database directly (use invitation.repository.ts)
 */
export const invitationService = {
  provisionUser,

  /**
   * List pending invitations for an institution.
   */
  async listInvitations(institutionId: string) {
    return invitationRepository.listForInstitution(institutionId);
  },

  /**
   * Revoke a pending invitation.
   * Tenant-scoped through institution ID.
   */
  async revokeInvitation(
    invitationId: string,
    institutionId: string,
    actor: ActorContext,
  ): Promise<void> {
    const invitation = await invitationRepository.findByIdForInstitution(
      invitationId,
      institutionId,
    );

    if (!invitation) {
      throw new InvitationInvalidError();
    }

    if (invitation.status === "consumed") {
      throw new InvitationAlreadyConsumedError();
    }

    if (invitation.status === "revoked") {
      throw new InvitationRevokedError();
    }

    // Revoke + audit on ONE transaction (Audit Log plan §11): the business
    // commit and the audit append succeed or fail together.
    await getDb().transaction(async (tx) => {
      const revoked = await invitationRepository.revoke(invitationId, tx);
      if (!revoked) {
        throw new InvitationRevokedError();
      }

      await appendAuditEvent(tx, actor, {
        action: "invitation.revoke",
        targetEntity: "invitation",
        targetEntityId: invitationId,
        targetLabel: invitation.user.email,
        metadata: invitationMetadata(invitation.user.email),
      });
    });
  },

  /**
   * Reissue an invitation: revoke old pending, create new pending.
   * Transactional: old token is invalidated, new token is returned.
   */
  async reissueInvitation(
    invitationId: string,
    institutionId: string,
    actor: ActorContext,
  ): Promise<{ id: string; token: string; expiresAt: Date }> {
    const invitation = await invitationRepository.findByIdForInstitution(
      invitationId,
      institutionId,
    );

    if (!invitation) {
      throw new InvitationInvalidError();
    }

    if (invitation.status === "consumed") {
      throw new InvitationAlreadyConsumedError();
    }

    // Generate new token
    const { rawToken, tokenHash, expiresAt } = issueInvitationToken();

    // Revoke the old pending invitation, create the new one, and append the
    // audit event on ONE transaction (Audit Log plan §11). Either all three
    // persist or none of them do.
    const newInvitation = await getDb().transaction(async (tx) => {
      // Revoke existing pending invitations for this membership
      await invitationRepository.revokePendingForMembership(
        invitation.membershipId,
        tx,
      );

      // Create new invitation
      const created = await invitationRepository.create(
        {
          membership_id: invitation.membershipId,
          token_hash: tokenHash,
          status: "pending",
          expires_at: expiresAt,
          created_by_membership_id: invitation.createdByMembershipId,
        },
        tx,
      );

      await appendAuditEvent(tx, actor, {
        action: "invitation.reissue",
        targetEntity: "invitation",
        targetEntityId: created.id,
        targetLabel: invitation.user.email,
        metadata: invitationMetadata(invitation.user.email),
      });

      return created;
    });

    return {
      id: newInvitation.id,
      token: rawToken,
      expiresAt,
    };
  },

  /**
   * Activate an account using an invitation token.
   *
   * Two cases:
   * CASE A â€” First-link: auth_user_id IS NULL, set auth_user_id + activate membership
   * CASE B â€” Already-linked: auth_user_id matches, activate membership only
   *
   * Returns the activated user and membership data.
   */
  async activateAccount(
    rawToken: string,
    supabaseAuthUserId: string,
    supabaseEmail: string,
  ): Promise<{
    user: { id: string; email: string; status: string };
    membership: { id: string; status: string };
  }> {
    // 1. Hash the submitted token and look up the invitation
    const tokenHash = hashInvitationToken(rawToken);
    const invitation = await invitationRepository.findByTokenHash(tokenHash);

    if (!invitation) {
      throw new InvitationInvalidError();
    }

    // 2. Validate invitation status
    if (invitation.status === "consumed") {
      throw new InvitationAlreadyConsumedError();
    }
    if (invitation.status === "revoked") {
      throw new InvitationRevokedError();
    }

    // 3. Validate invitation expiry
    if (new Date() > invitation.expiresAt) {
      throw new InvitationExpiredError();
    }

    // 4. Validate membership status (must be invited)
    if (invitation.membership.status !== "invited") {
      throw new MembershipNotInvitedError();
    }

    // 5. Validate application account status
    const accountStatus = invitation.user.status;
    if (accountStatus === "suspended") {
      throw new AccountSuspendedError();
    }
    if (accountStatus === "deactivated") {
      throw new AccountDeactivatedError();
    }

    // 6. Determine identity linkage case
    const currentAuthUserId = invitation.user.authUserId;

    if (currentAuthUserId === null) {
      // CASE A: First-link â€” auth_user_id is NULL
      // 6a. Verify email consistency (case-insensitive)
      const normalizedJwtEmail = supabaseEmail.toLowerCase();
      const normalizedAppEmail = invitation.user.email.toLowerCase();

      if (normalizedJwtEmail !== normalizedAppEmail) {
        throw new InvitationEmailMismatchError();
      }

      // 6b. Verify current Supabase auth ID not linked elsewhere
      const existingLinkage = await invitationRepository.findUserByAuthUserId(
        supabaseAuthUserId,
      );
      if (existingLinkage && existingLinkage.id !== invitation.user.id) {
        throw new AccountAlreadyLinkedError();
      }

      // 6c. Link auth_user_id (conditional update WHERE auth_user_id IS NULL)
      const linked = await invitationRepository.linkAuthUser(
        invitation.user.id,
        supabaseAuthUserId,
        "active",
      );
      if (!linked) {
        // Race condition: another request linked this user
        throw new AccountAlreadyLinkedError();
      }
    } else if (currentAuthUserId === supabaseAuthUserId) {
      // CASE B: Already-linked â€” auth_user_id matches
      // No auth_user_id change needed, no account status change needed
    } else {
      // CASE C: Different identity â€” conflict
      throw new AccountLinkConflictError();
    }

    // 7. Activate the membership (conditional update WHERE status = 'invited')
    const activated = await invitationRepository.activateMembership(
      invitation.membershipId,
    );
    if (!activated) {
      throw new MembershipNotInvitedError();
    }

    // 8. Consume the invitation
    const consumed = await invitationRepository.consume(
      invitation.id,
      supabaseAuthUserId,
    );
    if (!consumed) {
      // Race condition: another request consumed this invitation
      throw new InvitationAlreadyConsumedError();
    }

    return {
      user: {
        id: invitation.user.id,
        email: invitation.user.email,
        status: currentAuthUserId === null ? "active" : invitation.user.status,
      },
      membership: {
        id: invitation.membershipId,
        status: "active",
      },
    };
  },
};
