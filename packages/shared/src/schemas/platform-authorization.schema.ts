import { z } from "zod";

/**
 * Platform admin authorization response schema.
 *
 * Returned by GET /api/v1/me/platform-authorization.
 * Minimal boolean-only contract for frontend gating.
 *
 * No platform administrator row IDs, timestamps, status enum,
 * tenant data, roles, or permissions are exposed.
 */
export const platformAuthorizationResponseSchema = z.object({
  isPlatformAdmin: z.boolean(),
});

export type PlatformAuthorizationResponse = z.infer<
  typeof platformAuthorizationResponseSchema
>;