export {
  TENANT_OWNERSHIP_CLASSES,
  TENANT_OWNERSHIP_REGISTRY,
  TENANT_SCOPED_OWNERSHIP,
  auditTenantOwnership,
  getTenantOwnership,
  isTenantScoped,
  resolveTenantOwnershipAnchor,
} from "./tenant-ownership.js";
export type {
  TenantOwnershipAnchor,
  TenantOwnershipAudit,
  TenantOwnershipClass,
  TenantOwnershipDescriptor,
  TenantParentHop,
} from "./tenant-ownership.js";

export {
  APP_SECURITY_FUNCTIONS,
  APP_SECURITY_SCHEMA,
  EMPTY_DATABASE_SECURITY_CONTEXT,
  JWT_CLAIMS_SOURCES,
  SECURITY_CONTEXT_SETTINGS,
  assertUuid,
  clearTransactionSecurityContext,
  isUuid,
  readDatabaseSecurityContext,
  setTransactionSecurityContext,
  transactionSecurityContextStatement,
} from "./security-context.js";
export type {
  DatabaseSecurityContext,
  DatabaseSecurityContextExecutor,
  ResolvedDatabaseSecurityContext,
} from "./security-context.js";

export {
  RESTRICTED_ROLE_NAME,
  directTenantTables,
  tenantRlsTables,
  transitiveTenantTables,
  ensureRestrictedRole,
} from "./restricted-role.js";
export type {
  RestrictedRoleExecutor,
  RestrictedRoleOptions,
  RestrictedRoleReport,
} from "./restricted-role.js";

export {
  GLOBAL_EXPOSURE_REGISTRY,
  NON_TENANT_OWNERSHIP_CLASSES,
  assertGlobalExposureCoverage,
  getGlobalExposure,
  globalExposureTables,
  nonTenantTables,
  restrictedReadOnlyTables,
} from "./global-exposure.js";
export type {
  GlobalExposureClass,
  GlobalExposureDescriptor,
  GlobalRlsState,
} from "./global-exposure.js";

export {
  ANON_REQUEST_ROLE,
  ANON_REPRESENTATIVE_TABLES,
  AUTHENTICATED_REQUEST_ROLE,
  REQUEST_ROLE_NAMES,
  ensureRequestSimulationRoles,
} from "./request-roles.js";
export type {
  RequestClaimRole,
  RequestRoleProvisionReport,
  RequestSimulationRolesReport,
} from "./request-roles.js";

export {
  ClaimBridgeError,
  MAX_DATABASE_CLAIMS_BYTES,
  applyValidatedTenantContext,
  applyVerifiedDatabaseClaims,
  serializeVerifiedClaims,
  validateTenantContext,
  withRestrictedRequestContext,
} from "./claim-bridge.js";
export type {
  ClaimBridgeClient,
  ClaimBridgeExecutor,
  RequestedTenantContext,
  RestrictedRequestContextOptions,
  ValidatedTenantContext,
  VerifiedDatabaseClaims,
} from "./claim-bridge.js";
