export { requireIdentity } from "./require-identity.js";
export type { AuthenticatedIdentity } from "./require-identity.js";

export { requireTenant } from "./require-tenant.js";

export {
  resolveMembershipAuthorization,
  type AuthorizationContext,
} from "./authorization-context.js";

export { requireAuthorization } from "./require-authorization.js";

export { requirePermission } from "./require-permission.js";

export {
  requireFeature,
  requireAnyFeature,
  requireAllFeatures,
} from "./feature-gate.js";

export {
  resolvePlatformAdministrator,
  type PlatformAdministratorContext,
} from "./platform-admin-context.js";

export { requirePlatformAdmin } from "./require-platform-admin.js";
