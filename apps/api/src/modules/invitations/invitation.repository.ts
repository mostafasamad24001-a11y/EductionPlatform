import { eq, and } from "drizzle-orm";
import { invitations } from "@education-template/database";
import type { NewInvitation } from "@education-template/database";
import { getDb } from "../../lib/db/database.js";
import { executorOf, type DbExecutor } from "./invitation.executor.js";
import { invitationQueryRepository } from "./invitation.query.repository.js";
import { invitationUserRepository } from "./invitation.user.repository.js";

export type {
  InvitationRecord,
  InvitationLookupRecord,
} from "./invitation.query.repository.js";

/**
 * Invitation repository — data access layer for invitations.
 *
 * Responsibilities ONLY:
 * - Query/insert/update invitations
 * - Join membership and user data as needed
 * - Enforce tenant scoping via membership.institution_id
 *
 * Does NOT:
 * - Generate tokens (use invitation-token.ts)
 * - Check permissions (use service layer)
 * - Handle HTTP concerns (use routes)
 *
 * Implementation is split by responsibility:
 * - `invitation.query.repository.ts` — token / id / institution lookups
 * - `invitation.user.repository.ts` — user, membership, role and account-link
 * - this file — invitation lifecycle writes (create / revoke / consume)
 *
 * The lifecycle writes that take part in an invitation transaction accept an
 * optional trailing {@link DbExecutor} (Audit Log plan §11 invitation atomicity).
 */
export const invitationRepository = {
  ...invitationQueryRepository,
  ...invitationUserRepository,

  /**
   * Create a new invitation.
   */
  async create(data: NewInvitation, executor?: DbExecutor): Promise<{ id: string }> {
    const db = executorOf(executor);

    const rows = await db
      .insert(invitations)
      .values(data)
      .returning({ id: invitations.id });

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create invitation");
    }
    return { id: row.id };
  },

  /**
   * Revoke a pending invitation.
   * Only transitions pending → revoked.
   * Returns true if a row was updated.
   */
  async revoke(invitationId: string, executor?: DbExecutor): Promise<boolean> {
    const db = executorOf(executor);

    const result = await db
      .update(invitations)
      .set({ status: "revoked", updated_at: new Date() })
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.status, "pending"),
        ),
      )
      .returning({ id: invitations.id });

    return result.length > 0;
  },

  /**
   * Revoke all pending invitations for a membership.
   * Used during reissue to invalidate the old token.
   */
  async revokePendingForMembership(
    membershipId: string,
    executor?: DbExecutor,
  ): Promise<void> {
    const db = executorOf(executor);

    await db
      .update(invitations)
      .set({ status: "revoked", updated_at: new Date() })
      .where(
        and(
          eq(invitations.membership_id, membershipId),
          eq(invitations.status, "pending"),
        ),
      );
  },

  /**
   * Consume a pending invitation.
   * Transitions pending → consumed with audit fields.
   * Uses conditional update to prevent races.
   * Returns true if a row was updated.
   */
  async consume(
    invitationId: string,
    consumedByAuthUserId: string,
  ): Promise<boolean> {
    const db = getDb();

    const now = new Date();
    const result = await db
      .update(invitations)
      .set({
        status: "consumed",
        consumed_at: now,
        consumed_by_auth_user_id: consumedByAuthUserId,
        updated_at: now,
      })
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.status, "pending"),
        ),
      )
      .returning({ id: invitations.id });

    return result.length > 0;
  },

  /**
   * Check if a pending invitation exists for a membership.
   * Used to enforce one-pending-per-membership at application level
   * (database partial unique index is the final invariant).
   */
  async hasPendingForMembership(membershipId: string): Promise<boolean> {
    const db = getDb();

    const rows = await db
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.membership_id, membershipId),
          eq(invitations.status, "pending"),
        ),
      )
      .limit(1);

    return rows.length > 0;
  },
};
