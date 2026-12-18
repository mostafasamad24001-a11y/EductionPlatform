import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { tenantApiClient } from "@/lib/tenant-request";
import { ApiClientError } from "@/lib/api-client";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { participationKeys } from "./participation-keys";

export interface MemberIdentity {
  membershipId: string;
  displayName: string | null;
  avatarUrl: string | null;
}

interface ResolveIdentitiesResponse {
  identities: MemberIdentity[];
}

/**
 * Batch resolve membership IDs to minimal user profiles.
 *
 * - Deduplicates IDs automatically
 * - Batches requests (max 100 IDs per request)
 * - Caches results with staleTime: 5 minutes
 * - Memoizes to prevent unnecessary re-renders
 * - Tenant-scoped: reads institutionId from InstitutionProvider context
 * - Fail-closed: requires academics.read permission
 */
export function useIdentityResolution(membershipIds: string[]): {
  identities: Map<string, MemberIdentity>;
  isLoading: boolean;
  error: ApiClientError | null;
} {
  const { selectedInstitutionId, isReady: institutionReady } = useInstitution();
  const { can, isLoading: authLoading, isError: authError } = useAuthorization();

  const hasPermission = can("academics.read");
  const hasInstitution = Boolean(selectedInstitutionId) && institutionReady;
  const enabled = hasInstitution && !authLoading && !authError && hasPermission;

  // Deduplicate and sort for consistent cache keys
  const uniqueIds = useMemo(() => {
    const unique = [...new Set(membershipIds)].filter(Boolean);
    return unique.sort();
  }, [membershipIds]);

  const query = useQuery<ResolveIdentitiesResponse, ApiClientError>({
    queryKey: enabled
      ? participationKeys.identities(selectedInstitutionId!, uniqueIds)
      : participationKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<ResolveIdentitiesResponse>("/memberships/resolve", selectedInstitutionId!, {
        method: "POST",
        body: { membershipIds: uniqueIds },
        signal,
      }),
    enabled: enabled && uniqueIds.length > 0,
    staleTime: 5 * 60_000, // 5 minutes
    retry: false,
  });

  const identities = useMemo(() => {
    const map = new Map<string, MemberIdentity>();
    if (query.data?.identities) {
      for (const identity of query.data.identities) {
        map.set(identity.membershipId, identity);
      }
    }
    return map;
  }, [query.data]);

  return {
    identities,
    isLoading: query.isLoading,
    error: query.error,
  };
}
