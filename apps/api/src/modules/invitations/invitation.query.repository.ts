import { eq, and, desc } from "drizzle-orm";
import {
  invitations,
  institution_memberships,
  application_users,
} from "@education-template/database";
import { getDb } from "../../lib/db/database.js";

/**
 * Invitation record with joined membership and user data.
 * Used for list responses and authorization checks.
 */
export interface InvitationRecord {
  id: string;
  membershipId: string;
  tokenHash: string;
  status: "pending" | "consumed" | "revoked";
  expiresAt: Date;
  consumedAt: Date | null;
  consumedByAuthUserId: string | null;
  createdByMembershipId: string;
  createdAt: Date;
  updatedAt: Date;
  // Joined data
  user: {
    id: string;
    email: string;
    displayName: string | null;
    authUserId: string | null;
    status: string;
  };
  membership: {
    id: string;
    institutionId: string;
    status: string;
  };
}

/**
 * Minimal invitation record for activation lookups.
 */
export interface InvitationLookupRecord {
  id: string;
  membershipId: string;
  tokenHash: string;
  status: "pending" | "consumed" | "revoked";
  expiresAt: Date;
  consumedAt: Date | null;
  consumedByAuthUserId: string | null;
  user: {
    id: string;
    email: string;
    authUserId: string | null;
    status: string;
  };
  membership: {
    id: string;
    institutionId: string;
    status: string;
  };
}

/**
 * Invitation query repository — read-only invitation lookups.
 *
 * Responsibilities ONLY:
 * - Look up invitations by token / id / institution
 * - Join membership and user data as needed
 * - Enforce tenant scoping via membership.institution_id
 */
export const invitationQueryRepository = {
  /**
   * Find an invitation by its token hash, with joined membership and user data.
   * Used during activation to look up the invitation from the submitted token.
   */
  async findByTokenHash(
    tokenHash: string,
  ): Promise<InvitationLookupRecord | null> {
    const db = getDb();

    const rows = await db
      .select({
        id: invitations.id,
        membershipId: invitations.membership_id,
        tokenHash: invitations.token_hash,
        status: invitations.status,
        expiresAt: invitations.expires_at,
        consumedAt: invitations.consumed_at,
        consumedByAuthUserId: invitations.consumed_by_auth_user_id,
        userId: application_users.id,
        userEmail: application_users.email,
        userAuthUserId: application_users.auth_user_id,
        userStatus: application_users.status,
        membershipIdJoined: institution_memberships.id,
        membershipInstitutionId: institution_memberships.institution_id,
        membershipStatus: institution_memberships.status,
      })
      .from(invitations)
      .innerJoin(
        institution_memberships,
        eq(invitations.membership_id, institution_memberships.id),
      )
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(eq(invitations.token_hash, tokenHash))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      membershipId: row.membershipId,
      tokenHash: row.tokenHash,
      status: row.status as InvitationLookupRecord["status"],
      expiresAt: row.expiresAt,
      consumedAt: row.consumedAt,
      consumedByAuthUserId: row.consumedByAuthUserId,
      user: {
        id: row.userId,
        email: row.userEmail,
        authUserId: row.userAuthUserId,
        status: row.userStatus,
      },
      membership: {
        id: row.membershipIdJoined,
        institutionId: row.membershipInstitutionId,
        status: row.membershipStatus,
      },
    };
  },

  /**
   * Find an invitation by ID, scoped to an institution via membership join.
   * Used for revoke/reissue operations with tenant isolation.
   */
  async findByIdForInstitution(
    invitationId: string,
    institutionId: string,
  ): Promise<InvitationRecord | null> {
    const db = getDb();

    const rows = await db
      .select({
        id: invitations.id,
        membershipId: invitations.membership_id,
        tokenHash: invitations.token_hash,
        status: invitations.status,
        expiresAt: invitations.expires_at,
        consumedAt: invitations.consumed_at,
        consumedByAuthUserId: invitations.consumed_by_auth_user_id,
        createdByMembershipId: invitations.created_by_membership_id,
        createdAt: invitations.created_at,
        updatedAt: invitations.updated_at,
        userId: application_users.id,
        userEmail: application_users.email,
        userDisplayName: application_users.display_name,
        userAuthUserId: application_users.auth_user_id,
        userStatus: application_users.status,
        membershipInstitutionId: institution_memberships.institution_id,
        membershipStatus: institution_memberships.status,
      })
      .from(invitations)
      .innerJoin(
        institution_memberships,
        eq(invitations.membership_id, institution_memberships.id),
      )
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(institution_memberships.institution_id, institutionId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      membershipId: row.membershipId,
      tokenHash: row.tokenHash,
      status: row.status as InvitationRecord["status"],
      expiresAt: row.expiresAt,
      consumedAt: row.consumedAt,
      consumedByAuthUserId: row.consumedByAuthUserId,
      createdByMembershipId: row.createdByMembershipId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      user: {
        id: row.userId,
        email: row.userEmail,
        displayName: row.userDisplayName,
        authUserId: row.userAuthUserId,
        status: row.userStatus,
      },
      membership: {
        id: row.membershipId,
        institutionId: row.membershipInstitutionId,
        status: row.membershipStatus,
      },
    };
  },

  /**
   * List all invitations for an institution (pending and consumed).
   * Scoped through membership.institution_id for tenant isolation.
   */
  async listForInstitution(
    institutionId: string,
  ): Promise<InvitationRecord[]> {
    const db = getDb();

    const rows = await db
      .select({
        id: invitations.id,
        membershipId: invitations.membership_id,
        tokenHash: invitations.token_hash,
        status: invitations.status,
        expiresAt: invitations.expires_at,
        consumedAt: invitations.consumed_at,
        consumedByAuthUserId: invitations.consumed_by_auth_user_id,
        createdByMembershipId: invitations.created_by_membership_id,
        createdAt: invitations.created_at,
        updatedAt: invitations.updated_at,
        userId: application_users.id,
        userEmail: application_users.email,
        userDisplayName: application_users.display_name,
        userAuthUserId: application_users.auth_user_id,
        userStatus: application_users.status,
        membershipInstitutionId: institution_memberships.institution_id,
        membershipStatus: institution_memberships.status,
      })
      .from(invitations)
      .innerJoin(
        institution_memberships,
        eq(invitations.membership_id, institution_memberships.id),
      )
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(
        and(
          eq(institution_memberships.institution_id, institutionId),
          eq(invitations.status, "pending"),
        ),
      )
      .orderBy(desc(invitations.created_at));

    return rows.map((row) => ({
      id: row.id,
      membershipId: row.membershipId,
      tokenHash: row.tokenHash,
      status: row.status as InvitationRecord["status"],
      expiresAt: row.expiresAt,
      consumedAt: row.consumedAt,
      consumedByAuthUserId: row.consumedByAuthUserId,
      createdByMembershipId: row.createdByMembershipId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      user: {
        id: row.userId,
        email: row.userEmail,
        displayName: row.userDisplayName,
        authUserId: row.userAuthUserId,
        status: row.userStatus,
      },
      membership: {
        id: row.membershipId,
        institutionId: row.membershipInstitutionId,
        status: row.membershipStatus,
      },
    }));
  },
};
