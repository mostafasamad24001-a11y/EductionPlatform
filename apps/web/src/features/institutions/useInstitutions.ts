import { useQuery } from "@tanstack/react-query";
import { meKeys } from "@/features/auth/me-keys";
import { apiClient, ApiClientError } from "@/lib/api-client";

/**
 * Institution as returned by GET /api/v1/me/institutions.
 * Matches the backend response shape.
 */
export interface InstitutionMembership {
  id: string;
  name: string;
  slug: string;
  membershipId: string;
  membershipStatus: "invited" | "active" | "suspended" | "archived";
  institutionStatus: "active" | "suspended" | "archived";
  selectable: boolean;
}

interface MeInstitutionsResponse {
  institutions: InstitutionMembership[];
}

/**
 * useInstitutions — fetch authenticated user's institution memberships.
 *
 * Only runs when isAuthenticated is true.
 * Returns the full list of memberships (including non-selectable)
 * so the frontend can render appropriate state.
 *
 * staleTime: 60s — memberships are relatively stable but revalidate
 * on refetch.
 */
export function useInstitutions(isAuthenticated: boolean): {
  institutions: InstitutionMembership[];
  selectableInstitutions: InstitutionMembership[];
  isLoading: boolean;
  error: ApiClientError | null;
  refetch: () => void;
} {
  const query = useQuery<MeInstitutionsResponse, ApiClientError>({
    queryKey: meKeys.institutions,
    queryFn: ({ signal }) => apiClient<MeInstitutionsResponse>("/me/institutions", { signal }),
    enabled: isAuthenticated,
    retry: false,
    staleTime: 60_000,
  });

  const allInstitutions = query.data?.institutions ?? [];
  const selectableInstitutions = allInstitutions.filter((i) => i.selectable);

  return {
    institutions: allInstitutions,
    selectableInstitutions,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
