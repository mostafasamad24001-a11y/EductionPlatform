import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { tenantApiClient } from "@/lib/tenant-request";
import { ApiClientError } from "@/lib/api-client";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { participationKeys } from "./participation-keys";

export interface MembershipCandidate {
  membershipId: string;
  displayName: string | null;
  email: string;
  avatarUrl: string | null;
  role: string;
  status: string;
}

export interface CandidateDiscoveryFilters {
  academicYearId?: string;
  academicProgramId?: string;
  academicLevelId?: string;
  subjectId?: string;
  role?: "student" | "teacher";
  search?: string;
  limit?: number;
  offset?: number;
}

interface CandidatesResponse {
  candidates: MembershipCandidate[];
  total: number;
  hasMore: boolean;
}

/**
 * Find memberships eligible for participation creation.
 *
 * - Paginates results
 * - Caches with staleTime: 1 minute
 * - Tenant-scoped: reads institutionId from InstitutionProvider context
 * - Fail-closed: requires academics.manage permission
 */
export function useCandidateDiscovery(filters: CandidateDiscoveryFilters): {
  candidates: MembershipCandidate[];
  total: number;
  hasMore: boolean;
  isLoading: boolean;
  error: ApiClientError | null;
} {
  const { selectedInstitutionId, isReady: institutionReady } = useInstitution();
  const { can, isLoading: authLoading, isError: authError } = useAuthorization();

  const hasPermission = can("academics.manage");
  const hasInstitution = Boolean(selectedInstitutionId) && institutionReady;
  const enabled = hasInstitution && !authLoading && !authError && hasPermission;

  // Memoize filters to prevent unnecessary re-renders
  const queryFilters = useMemo(
    () => ({
      academicYearId: filters.academicYearId,
      academicProgramId: filters.academicProgramId,
      academicLevelId: filters.academicLevelId,
      subjectId: filters.subjectId,
      role: filters.role,
      search: filters.search,
      limit: filters.limit ?? 50,
      offset: filters.offset ?? 0,
    }),
    [
      filters.academicYearId,
      filters.academicProgramId,
      filters.academicLevelId,
      filters.subjectId,
      filters.role,
      filters.search,
      filters.limit,
      filters.offset,
    ],
  );

  const query = useQuery<CandidatesResponse, ApiClientError>({
    queryKey: enabled
      ? participationKeys.candidates(selectedInstitutionId!, queryFilters)
      : participationKeys.all,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (queryFilters.academicYearId) params.set("academicYearId", queryFilters.academicYearId);
      if (queryFilters.academicProgramId) params.set("academicProgramId", queryFilters.academicProgramId);
      if (queryFilters.academicLevelId) params.set("academicLevelId", queryFilters.academicLevelId);
      if (queryFilters.subjectId) params.set("subjectId", queryFilters.subjectId);
      if (queryFilters.role) params.set("role", queryFilters.role);
      if (queryFilters.search) params.set("search", queryFilters.search);
      params.set("limit", String(queryFilters.limit));
      params.set("offset", String(queryFilters.offset));

      const queryString = params.toString();
      const path = `/memberships/candidates${queryString ? `?${queryString}` : ""}`;

      return tenantApiClient<CandidatesResponse>(path, selectedInstitutionId!, { signal });
    },
    enabled,
    staleTime: 60_000, // 1 minute
    retry: false,
  });

  return {
    candidates: query.data?.candidates ?? [],
    total: query.data?.total ?? 0,
    hasMore: query.data?.hasMore ?? false,
    isLoading: query.isLoading,
    error: query.error,
  };
}
