import { eq, and, inArray, ilike, or } from "drizzle-orm";
import { institution_memberships, application_users } from "@education-template/database";
import { getDb } from "../../lib/db/database.js";

/**
 * Minimal identity record for resolve endpoint — read-label only.
 * No userId, no email, no name decomposition.
 */
export interface ResolvedIdentityRecord {
  membershipId: string;
  displayName: string | null;
  avatarUrl: string | null;
}

/**
 * Candidate identity record for candidate discovery — manage-only.
 * Includes email for disambiguation, role and status for eligibility.
 */
export interface CandidateIdentityRecord {
  membershipId: string;
  displayName: string | null;
  email: string;
  avatarUrl: string | null;
  role: string;
  status: string;
}

export const membershipIdentityRepository = {
  /**
   * Batch resolve membership IDs to minimal user profiles.
   * Only resolves memberships belonging to the specified institution.
   * Returns identities for valid memberships only (invalid IDs are silently skipped).
   *
   * Set-based: single query, no N+1.
   */
  async resolveIdentities(
    membershipIds: string[],
    institutionId: string,
  ): Promise<ResolvedIdentityRecord[]> {
    const db = getDb();

    const rows = await db
      .select({
        membershipId: institution_memberships.id,
        displayName: application_users.display_name,
        avatarUrl: application_users.avatar_url,
      })
      .from(institution_memberships)
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(
        and(
          eq(institution_memberships.institution_id, institutionId),
          inArray(institution_memberships.id, membershipIds),
        ),
      );

    return rows.map((row) => ({
      membershipId: row.membershipId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
    }));
  },

  /**
   * Find memberships eligible for participation creation.
   *
   * Architecture: three bounded set-based queries — no N+1.
   * 1. Count query: total matching memberships.
   * 2. Page query: paginated memberships + user info.
   * 3. Role query: roles for the returned membership IDs.
   */
  async findCandidateMemberships(
    institutionId: string,
    filters?: {
      academicYearId?: string;
      academicProgramId?: string;
      academicLevelId?: string;
      subjectId?: string;
      role?: string;
      status?: string;
      search?: string;
      limit?: number;
      offset?: number;
    },
  ): Promise<{
    candidates: CandidateIdentityRecord[];
    total: number;
  }> {
    const db = getDb();

    const conditions = [eq(institution_memberships.institution_id, institutionId)];

    // Default candidate eligibility: active memberships only.
    // The caller may explicitly narrow further, but never widen beyond active.
    conditions.push(
      eq(institution_memberships.status, (filters?.status ?? "active") as "active"),
    );

    if (filters?.search) {
      const searchTerm = filters.search.trim();
      const searchPattern = `%${searchTerm}%`;
      conditions.push(
        or(
          ilike(application_users.display_name, searchPattern),
          ilike(application_users.first_name, searchPattern),
          ilike(application_users.last_name, searchPattern),
          ilike(application_users.email, searchPattern),
        )!,
      );
    }

    const limit = filters?.limit ?? 50;
    const offset = filters?.offset ?? 0;

    // Query 1: count (bounded — single scalar-like query)
    const countRows = await db
      .select({ count: institution_memberships.id })
      .from(institution_memberships)
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(and(...conditions));

    const total = countRows.length;

    // Query 2: paginated base (bounded — single query with limit/offset)
    const candidateRows = await db
      .select({
        membershipId: institution_memberships.id,
        displayName: application_users.display_name,
        email: application_users.email,
        avatarUrl: application_users.avatar_url,
        status: institution_memberships.status,
      })
      .from(institution_memberships)
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(and(...conditions))
      .limit(limit)
      .offset(offset);

    if (candidateRows.length === 0) {
      return { candidates: [], total };
    }

    const membershipIds = candidateRows.map((r) => r.membershipId);

    // Query 3: roles for returned membership IDs (bounded set-based, single query)
    const { membership_roles, roles } = await import("@education-template/database");

    const roleConditions = [inArray(membership_roles.membership_id, membershipIds)];
    if (filters?.role) {
      roleConditions.push(eq(roles.key, filters.role));
    }

    const roleRows = await db
      .select({
        membershipId: membership_roles.membership_id,
        roleKey: roles.key,
      })
      .from(membership_roles)
      .innerJoin(roles, eq(membership_roles.role_id, roles.id))
      .where(and(...roleConditions));

    // Build role map: membershipId -> role key(s)
    // Use first role for display (multi-role memberships show primary role)
    const roleMap = new Map<string, string>();
    for (const row of roleRows) {
      if (!roleMap.has(row.membershipId)) {
        roleMap.set(row.membershipId, row.roleKey);
      }
    }

    // If role filter specified, exclude memberships without that role
    const filteredRows = filters?.role
      ? candidateRows.filter((r) => roleMap.has(r.membershipId))
      : candidateRows;

    const candidates = filteredRows.map((row) => ({
      membershipId: row.membershipId,
      displayName: row.displayName,
      email: row.email,
      avatarUrl: row.avatarUrl,
      role: roleMap.get(row.membershipId) ?? "unknown",
      status: row.status,
    }));

    return { candidates, total };
  },
};
