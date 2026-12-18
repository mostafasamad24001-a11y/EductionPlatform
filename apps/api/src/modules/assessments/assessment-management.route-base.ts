import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";

export const base = [requireIdentity, requireTenant, requireAuthorization] as const;
export const manageBase = [...base, requirePermission("assessments.manage")] as const;
