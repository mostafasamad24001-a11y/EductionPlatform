import { useAuthorization } from "@/features/authorization/use-authorization";
import type { InstitutionFeatureFlag } from "@education-template/shared";

/**
 * Effective institution capabilities — derived from the canonical
 * authorization context (GET /me/authorization).
 *
 * The authorization context already runs through requireTenant, which
 * resolves the institution's enabled feature flags for every active
 * member. Deriving capabilities from it means:
 * - No extra HTTP request (single query per tenant carries authz + features)
 * - No admin-only permission requirement (students/teachers see flags too)
 * - One cache to invalidate on institution switch
 *
 * Returns a stable object with boolean flags for each known feature.
 * Unknown or missing features default to false (fail closed).
 */
export function useInstitutionCapabilities(): {
  capabilities: Readonly<Record<InstitutionFeatureFlag, boolean>>;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
} {
  const { authorization, isLoading, isError, error } = useAuthorization();

  const enabledSet = new Set(authorization?.enabledFeatures ?? []);

  return {
    capabilities: {
      announcements: enabledSet.has("announcements"),
      reports: enabledSet.has("reports"),
      content: enabledSet.has("content"),
    },
    isLoading,
    isError,
    error,
  };
}

/**
 * Convenience hook to check a single feature flag.
 */
export function useFeatureEnabled(
  feature: InstitutionFeatureFlag,
): { enabled: boolean; isLoading: boolean; isError: boolean } {
  const { capabilities, isLoading, isError } = useInstitutionCapabilities();
  return {
    enabled: capabilities[feature],
    isLoading,
    isError,
  };
}
