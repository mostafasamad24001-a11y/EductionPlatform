import type { QueryKey } from "@tanstack/react-query";

/**
 * Authorization query key factory.
 *
 * Canonical key structure:
 * ["authorization", applicationUserId, institutionId]
 *
 * Both dimensions are mandatory:
 * - identity (applicationUserId) — prevents cross-user cache reuse
 * - tenant (institutionId) — prevents cross-institution cache reuse
 *
 * Use this factory everywhere instead of scattered hand-written keys.
 * Invalidation uses authorizationKeys.all for broad invalidation.
 */
export const authorizationKeys = {
  all: ["authorization"] as const,
  context: (applicationUserId: string, institutionId: string): QueryKey => [
    "authorization",
    applicationUserId,
    institutionId,
  ],
};
