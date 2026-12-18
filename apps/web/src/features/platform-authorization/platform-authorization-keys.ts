import type { QueryKey } from "@tanstack/react-query";

/**
 * Platform authorization query key factory.
 *
 * Canonical key structure:
 * ["platform-authorization", applicationUserId]
 *
 * Identity dimension is mandatory — prevents cross-user cache reuse.
 * No institution dimension — platform authority is global.
 *
 * Use this factory everywhere instead of scattered hand-written keys.
 * Invalidation uses platformAuthorizationKeys.all for broad invalidation.
 */
export const platformAuthorizationKeys = {
  all: ["platform-authorization"] as const,
  context: (applicationUserId: string): QueryKey => [
    "platform-authorization",
    applicationUserId,
  ],
};