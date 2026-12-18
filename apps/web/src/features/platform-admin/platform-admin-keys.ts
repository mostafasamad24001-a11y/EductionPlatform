import type { QueryKey } from "@tanstack/react-query";
import type {
  InstitutionSortBy,
  InstitutionSortDirection,
  PlatformUserSortBy,
  PlatformUserSortDirection,
} from "@education-template/shared";

/**
 * Platform Admin query key factory (plan §24.1).
 *
 * Canonical shape:
 *   ["platform-admin", applicationUserId, <resource>, <resourceSpecific>...]
 *
 * Identity dimension (`applicationUserId`) is mandatory — platform
 * administrator rows carry emails, display names and the institution
 * inventory, so the cache must never be shared across identities.
 *
 * Must NEVER carry a tenant dimension: no `institutionMembershipId`, no
 * tenant `institutionId`, no `X-Institution-Id`. Platform Admin is a global
 * plane, so switching the selected tenant institution must produce byte
 * identical keys (proven by platform-admin-keys.test.ts).
 *
 * Distinct family from `platformAuthorizationKeys` (root
 * `["platform-authorization"]`) — discovery stays separate from data.
 */

export interface PlatformAdministratorFilters {
  status?: "active" | "revoked";
  limit?: number;
  offset?: number;
}

export interface PlatformInstitutionFilters {
  status?: "active" | "suspended" | "archived";
  search?: string;
  sortBy?: InstitutionSortBy;
  sortDirection?: InstitutionSortDirection;
  limit?: number;
  offset?: number;
}

/**
 * Global user directory filters (Phase 3 — Prompt 5). Deliberately no tenant
 * and no membership dimension: a directory search is cross-institution.
 */
export interface PlatformUserFilters {
  status?: "invited" | "active" | "suspended" | "deactivated";
  search?: string;
  sortBy?: PlatformUserSortBy;
  sortDirection?: PlatformUserSortDirection;
  limit?: number;
  offset?: number;
}

export const platformAdminKeys = {
  all: ["platform-admin"] as const,

  scope: (applicationUserId: string) =>
    ["platform-admin", applicationUserId] as const,

  administrators: (
    applicationUserId: string,
    filters?: PlatformAdministratorFilters,
  ) =>
    [
      ...platformAdminKeys.scope(applicationUserId),
      "administrators",
      filters ?? {},
    ] as const,

  /** Root of the administrators family — grant/revoke invalidation target. */
  administratorsRoot: (applicationUserId: string) =>
    [
      ...platformAdminKeys.scope(applicationUserId),
      "administrators",
    ] as const,

  institutions: (
    applicationUserId: string,
    filters?: PlatformInstitutionFilters,
  ) =>
    [
      ...platformAdminKeys.scope(applicationUserId),
      "institutions",
      filters ?? {},
    ] as const,

  /** Root of the institutions family — lifecycle invalidation target. */
  institutionsRoot: (applicationUserId: string) =>
    [
      ...platformAdminKeys.scope(applicationUserId),
      "institutions",
    ] as const,

  institutionDetail: (applicationUserId: string, institutionId: string) =>
    [
      ...platformAdminKeys.scope(applicationUserId),
      "institution",
      institutionId,
    ] as const,

  /** Global user directory list (Phase 3 — Prompt 5). */
  users: (applicationUserId: string, filters?: PlatformUserFilters) =>
    [
      ...platformAdminKeys.scope(applicationUserId),
      "users",
      filters ?? {},
    ] as const,

  /** Root of the users family — bulk invalidation target (never mutated today). */
  usersRoot: (applicationUserId: string) =>
    [...platformAdminKeys.scope(applicationUserId), "users"] as const,

  /**
   * One directory row's detail. The second id is the *target* of the lookup
   * (a resource id, not the caller's identity dimension) — platform admins may
   * open any application user.
   */
  userDetail: (applicationUserId: string, targetApplicationUserId: string) =>
    [
      ...platformAdminKeys.scope(applicationUserId),
      "user",
      targetApplicationUserId,
    ] as const,
};

/** Narrow guard for callers that must not hand-build keys. */
export type PlatformAdminQueryKey = QueryKey;
