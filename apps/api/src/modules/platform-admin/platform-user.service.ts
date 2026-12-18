import type {
  ListPlatformUsersQuery,
  ListPlatformUsersResponse,
  PlatformUserDetail,
  PlatformUserDetailResponse,
  PlatformUserItem,
  PlatformUserMembership,
} from "@education-template/shared";
import { ApplicationUserNotFoundError } from "../../lib/errors/app-errors.js";
import {
  platformUserRepository,
  type PlatformUserMembershipCounts,
  type PlatformUserMembershipRow,
  type PlatformUserRow,
} from "./platform-user.repository.js";

function toItem(
  row: PlatformUserRow,
  counts: PlatformUserMembershipCounts,
): PlatformUserItem {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    status: row.status,
    preferredLanguage: row.preferredLanguage,
    membershipCount: counts.total,
    activeMembershipCount: counts.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMembership(row: PlatformUserMembershipRow): PlatformUserMembership {
  return {
    membershipId: row.membershipId,
    status: row.status,
    joinedAt: row.joinedAt.toISOString(),
    roles: [...row.roles],
    institution: { ...row.institution },
  };
}

/**
 * Global user directory service — read-only (Phase 3 — Prompt 5).
 *
 * No mutation, no impersonation, no login-as, no auth-provider call: the only
 * two operations are the bounded list and the single-user detail. Every value
 * that leaves this module is produced by the explicit mappers above, so a
 * column that is not declared here cannot reach a response even if the
 * repository one day selects it.
 */
export const platformUserService = {
  /**
   * Bounded global list with `hasMore` computed from the total.
   * Round trips: page + count in parallel, then one grouped membership
   * aggregate for the page — three statements, independent of page size.
   */
  async list(
    query: ListPlatformUsersQuery,
  ): Promise<ListPlatformUsersResponse> {
    const filter = {
      limit: query.limit,
      offset: query.offset,
      status: query.status,
      search: query.search?.trim() || undefined,
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    };
    const [rows, total] = await Promise.all([
      platformUserRepository.page(filter),
      platformUserRepository.count(filter),
    ]);
    const counts = await platformUserRepository.membershipCounts(
      rows.map((row) => row.id),
    );
    const items = rows.map((row) =>
      toItem(row, counts.get(row.id) ?? { total: 0, active: 0 }),
    );
    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + items.length < total,
    };
  },

  /**
   * Single user detail — unknown uuid is `404 APPLICATION_USER_NOT_FOUND`.
   * The membership overview doubles as the count source, so the detail path
   * costs exactly two statements (user row, then memberships + roles).
   */
  async getById(
    applicationUserId: string,
  ): Promise<PlatformUserDetailResponse> {
    const row = await platformUserRepository.findById(applicationUserId);
    if (!row) throw new ApplicationUserNotFoundError();
    const memberships = await platformUserRepository.membershipsFor(row.id);
    const counts = {
      total: memberships.length,
      active: memberships.filter((membership) => membership.status === "active")
        .length,
    };
    return { user: toDetail(row, counts, memberships) };
  },
};

function toDetail(
  row: PlatformUserRow,
  counts: PlatformUserMembershipCounts,
  memberships: PlatformUserMembershipRow[],
): PlatformUserDetail {
  return {
    ...toItem(row, counts),
    memberships: memberships.map(toMembership),
  };
}
