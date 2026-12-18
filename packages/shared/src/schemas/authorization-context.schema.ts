import { z } from "zod";
import { PermissionKeySchema } from "./permissions.schema.js";

/**
 * Authorization context response schema.
 *
 * Returned by GET /api/v1/me/authorization.
 * Contains the validated tenant-scoped authorization state
 * for the currently authenticated user and selected institution.
 *
 * Roles are informational only — display labels, badges, admin context.
 * Permissions are the canonical authorization primitives.
 * Frontend authorization decisions use permissions, not roles.
 */
export const authorizationContextResponseSchema = z.object({
  institutionId: z.string().guid(),
  membershipId: z.string().guid(),
  roles: z.array(z.string().min(1)),
  permissions: z.array(PermissionKeySchema),
  /**
   * Institution feature flags enabled for the current tenant.
   *
   * Optional for backward compatibility with older cached responses;
   * consumers must fail closed (treat missing as "no features enabled").
   */
  enabledFeatures: z.array(z.string().min(1)).optional(),
});

export type AuthorizationContextResponse = z.infer<
  typeof authorizationContextResponseSchema
>;
