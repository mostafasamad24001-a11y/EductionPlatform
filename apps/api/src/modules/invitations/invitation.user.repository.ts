import { eq, and, isNull } from "drizzle-orm";
import {
  institution_memberships,
  application_users,
  roles,
  membership_roles,
} from "@education-template/database";
import { getDb } from "../../lib/db/database.js";
import { executorOf, type DbExecutor } from "./invitation.executor.js";

/**
 * Invitation user repository — application-user, membership, role and
 * account-link data access used by invitation provisioning and activation.
 *
 * Responsibilities ONLY:
 * - Resolve/create the invited application user
 * - Resolve/create the invited membership and its roles
 * - First-link account binding and membership activation
 *
 * Statements that participate in an invitation transaction accept an optional
 * trailing {@link DbExecutor} (Audit Log plan §11 invitation atomicity).
 */
export const invitationUserRepository = {
  /**
   * Verify actor has system admin role on their membership.
   * Queries membership_roles → roles where roles.key = 'admin' AND roles.is_system = true.
   */
  async verifySystemAdminRole(membershipId: string): Promise<boolean> {
    const db = getDb();

    const rows = await db
      .select({ roleId: roles.id })
      .from(membership_roles)
      .innerJoin(roles, eq(membership_roles.role_id, roles.id))
      .where(
        and(
          eq(membership_roles.membership_id, membershipId),
          eq(roles.key, "admin"),
          eq(roles.is_system, true),
        ),
      )
      .limit(1);

    return rows.length > 0;
  },

  /**
   * Find an application user by normalized email.
   */
  async findUserByEmail(
    email: string,
    executor?: DbExecutor,
  ): Promise<{ id: string; email: string; authUserId: string | null; status: string } | null> {
    const db = executorOf(executor);

    const rows = await db
      .select({
        id: application_users.id,
        email: application_users.email,
        authUserId: application_users.auth_user_id,
        status: application_users.status,
      })
      .from(application_users)
      .where(eq(application_users.email, email.toLowerCase()))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      email: row.email,
      authUserId: row.authUserId,
      status: row.status,
    };
  },

  /**
   * Create a new application user with auth_user_id = NULL, status = 'invited'.
   */
  async createUser(
    email: string,
    displayName?: string,
    executor?: DbExecutor,
  ): Promise<string> {
    const db = executorOf(executor);

    const rows = await db
      .insert(application_users)
      .values({
        email: email.toLowerCase(),
        display_name: displayName ?? null,
        auth_user_id: null,
        status: "invited",
      })
      .returning({ id: application_users.id });

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create application user");
    }
    return row.id;
  },

  /**
   * Check if a membership exists for a user in an institution.
   */
  async findMembership(
    userId: string,
    institutionId: string,
    executor?: DbExecutor,
  ): Promise<{ id: string; status: string } | null> {
    const db = executorOf(executor);

    const rows = await db
      .select({
        id: institution_memberships.id,
        status: institution_memberships.status,
      })
      .from(institution_memberships)
      .where(
        and(
          eq(institution_memberships.user_id, userId),
          eq(institution_memberships.institution_id, institutionId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return { id: row.id, status: row.status };
  },

  /**
   * Create a new membership with status = 'invited'.
   */
  async createMembership(
    userId: string,
    institutionId: string,
    executor?: DbExecutor,
  ): Promise<string> {
    const db = executorOf(executor);

    const rows = await db
      .insert(institution_memberships)
      .values({
        user_id: userId,
        institution_id: institutionId,
        status: "invited",
      })
      .returning({ id: institution_memberships.id });

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create membership");
    }
    return row.id;
  },

  /**
   * Find roles by their keys. Returns only system roles.
   */
  async findSystemRolesByKeys(
    roleKeys: string[],
    executor?: DbExecutor,
  ): Promise<Array<{ id: string; key: string }>> {
    const db = executorOf(executor);

    if (roleKeys.length === 0) return [];

    const rows = await db
      .select({ id: roles.id, key: roles.key })
      .from(roles)
      .where(
        and(
          eq(roles.is_system, true),
        ),
      );

    // Filter to requested keys (case-insensitive)
    const keySet = new Set(roleKeys.map((k) => k.toLowerCase()));
    return rows.filter((row) => keySet.has(row.key.toLowerCase()));
  },

  /**
   * Assign roles to a membership (insert membership_roles).
   */
  async assignRoles(
    membershipId: string,
    roleIds: string[],
    executor?: DbExecutor,
  ): Promise<void> {
    const db = executorOf(executor);

    if (roleIds.length === 0) return;

    await db.insert(membership_roles).values(
      roleIds.map((roleId) => ({
        membership_id: membershipId,
        role_id: roleId,
      })),
    );
  },

  /**
   * Update application user: set auth_user_id and status.
   * Uses conditional update (WHERE auth_user_id IS NULL) to prevent races.
   * Returns true if a row was updated.
   */
  async linkAuthUser(
    applicationUserId: string,
    authUserId: string,
    newStatus: string,
  ): Promise<boolean> {
    const db = getDb();

    const result = await db
      .update(application_users)
      .set({
        auth_user_id: authUserId,
        status: newStatus as "invited" | "active" | "suspended" | "deactivated",
        updated_at: new Date(),
      })
      .where(
        and(
          eq(application_users.id, applicationUserId),
          isNull(application_users.auth_user_id),
        ),
      )
      .returning({ id: application_users.id });

    return result.length > 0;
  },

  /**
   * Activate a membership from 'invited' to 'active'.
   * Uses conditional update to prevent activating non-invited memberships.
   * Returns true if a row was updated.
   */
  async activateMembership(membershipId: string): Promise<boolean> {
    const db = getDb();

    const result = await db
      .update(institution_memberships)
      .set({
        status: "active",
        updated_at: new Date(),
      })
      .where(
        and(
          eq(institution_memberships.id, membershipId),
          eq(institution_memberships.status, "invited"),
        ),
      )
      .returning({ id: institution_memberships.id });

    return result.length > 0;
  },

  /**
   * Check if an auth_user_id is already linked to an application user.
   */
  async findUserByAuthUserId(
    authUserId: string,
  ): Promise<{ id: string; email: string; status: string } | null> {
    const db = getDb();

    const rows = await db
      .select({
        id: application_users.id,
        email: application_users.email,
        status: application_users.status,
      })
      .from(application_users)
      .where(eq(application_users.auth_user_id, authUserId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return { id: row.id, email: row.email, status: row.status };
  },
};
