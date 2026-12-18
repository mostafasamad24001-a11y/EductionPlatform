import type { FastifyRequest, FastifyReply } from "fastify";
import { InstitutionFeatureFlag } from "@education-template/shared";
import { FeatureDisabledError } from "../lib/errors/app-errors.js";

/**
 * Feature gate — Fastify preHandler for institution feature flag checks.
 *
 * Assumes requireIdentity, requireTenant, and requireAuthorization have already
 * succeeded (request.auth, request.tenant, request.authorization exist).
 *
 * The feature flag is checked against the institution's configuration.
 * If the feature is not enabled, returns 403 FEATURE_DISABLED.
 *
 * This gate runs AFTER tenant lifecycle validation (so suspended/archived
 * institutions never reach this check — they fail earlier).
 *
 * Responsibilities ONLY:
 * 1. Confirm tenant context exists (fail safely)
 * 2. Read enabled features from tenant context (already resolved by requireTenant)
 * 3. Check if the required feature is enabled
 * 4. Return 403 FEATURE_DISABLED if missing
 *
 * Does NOT:
 * - Query the database (uses cached config from requireTenant)
 * - Check permissions (use requirePermission for that)
 * - Cache anything
 */
export function requireFeature(
  feature: InstitutionFeatureFlag,
): (request: FastifyRequest, reply: FastifyReply) => Promise<void> {
  return async function requireFeatureHandler(
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> {
    // 1. Confirm tenant context exists
    if (!request.tenant) {
      throw new Error(
        "requireFeature called without requireTenant — " +
          "preHandler order must be [requireIdentity, requireTenant, requireAuthorization, requireFeature]",
      );
    }

    // 2. Check if institution configuration has the feature enabled
    // The tenant context should include the institution config with enabledFeatures
    const enabledFeatures = request.tenant.institution.enabledFeatures ?? [];
    if (!enabledFeatures.includes(feature)) {
      throw new FeatureDisabledError(feature);
    }
  };
}

/**
 * Feature gate that checks multiple features — passes if ANY of the features
 * are enabled. Useful when a route serves multiple feature domains.
 */
export function requireAnyFeature(
  features: readonly InstitutionFeatureFlag[],
): (request: FastifyRequest, reply: FastifyReply) => Promise<void> {
  return async function requireAnyFeatureHandler(
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> {
    if (!request.tenant) {
      throw new Error(
        "requireAnyFeature called without requireTenant",
      );
    }

    const enabledFeatures = request.tenant.institution.enabledFeatures ?? [];
    const hasFeature = features.some((f) => enabledFeatures.includes(f));
    if (!hasFeature) {
      // Report the first feature as the primary one for error reporting
      const firstFeature = features[0];
      if (!firstFeature) {
        throw new Error("requireAnyFeature called with empty features array");
      }
      throw new FeatureDisabledError(firstFeature);
    }
  };
}

/**
 * Feature gate that checks multiple features — passes only if ALL features
 * are enabled. Useful for composite operations.
 */
export function requireAllFeatures(
  features: readonly InstitutionFeatureFlag[],
): (request: FastifyRequest, reply: FastifyReply) => Promise<void> {
  return async function requireAllFeaturesHandler(
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> {
    if (!request.tenant) {
      throw new Error(
        "requireAllFeatures called without requireTenant",
      );
    }

    const enabledFeatures = request.tenant.institution.enabledFeatures ?? [];
    const hasAllFeatures = features.every((f) => enabledFeatures.includes(f));
    if (!hasAllFeatures) {
      // Report the first missing feature
      const missing = features.find((f) => !enabledFeatures.includes(f));
      if (missing) {
        throw new FeatureDisabledError(missing);
      }
      const firstFeature = features[0];
      if (!firstFeature) {
        throw new Error("requireAllFeatures called with empty features array");
      }
      throw new FeatureDisabledError(firstFeature);
    }
  };
}