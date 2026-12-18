import { useQuery } from "@tanstack/react-query";
import {
  listPlatformInstitutionsResponseSchema,
  type ListPlatformInstitutionsResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import {
  platformAdminKeys,
  type PlatformInstitutionFilters,
} from "./platform-admin-keys";

/**
 * GET /api/v1/platform/institutions — read-only platform institution list.
 *
 * Raw `apiClient` (no tenant wrapper), identity-scoped key, shared Zod parse.
 * V1 performs no institution mutation, so this cache is never invalidated by
 * administrator grant/revoke (plan §24.3).
 */
export function usePlatformInstitutions(
  filters: PlatformInstitutionFilters = {},
) {
  const { isAuthenticated, isPasswordRecovery } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const enabled =
    isAuthenticated && !isPasswordRecovery && Boolean(applicationUserId);

  return useQuery<ListPlatformInstitutionsResponse, ApiClientError>({
    queryKey: enabled
      ? platformAdminKeys.institutions(applicationUserId, filters)
      : platformAdminKeys.all,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      params.set("limit", String(filters.limit ?? 20));
      params.set("offset", String(filters.offset ?? 0));
      if (filters.status) params.set("status", filters.status);
      if (filters.search) params.set("search", filters.search);
      if (filters.sortBy) params.set("sortBy", filters.sortBy);
      if (filters.sortDirection) params.set("sortDirection", filters.sortDirection);
      const raw = await apiClient<unknown>(
        `/platform/institutions?${params.toString()}`,
        { signal },
      );
      return listPlatformInstitutionsResponseSchema.parse(raw);
    },
    enabled,
    retry: false,
  });
}
