import { useQuery } from "@tanstack/react-query";
import {
  listPlatformAdministratorsResponseSchema,
  type ListPlatformAdministratorsResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import {
  platformAdminKeys,
  type PlatformAdministratorFilters,
} from "./platform-admin-keys";

/**
 * GET /api/v1/platform/administrators — global platform administrator list.
 *
 * Uses the raw `apiClient` (Authorization header only): platform routes never
 * send `X-Institution-Id`, so this query is tenant independent by construction.
 *
 * Fail-closed: disabled while unauthenticated, in password recovery, or while
 * the canonical `/me` identity has not resolved.
 */
export function usePlatformAdministrators(
  filters: PlatformAdministratorFilters = {},
) {
  const { isAuthenticated, isPasswordRecovery } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const enabled =
    isAuthenticated && !isPasswordRecovery && Boolean(applicationUserId);

  return useQuery<ListPlatformAdministratorsResponse, ApiClientError>({
    queryKey: enabled
      ? platformAdminKeys.administrators(applicationUserId, filters)
      : platformAdminKeys.all,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      params.set("limit", String(filters.limit ?? 20));
      params.set("offset", String(filters.offset ?? 0));
      if (filters.status) params.set("status", filters.status);
      const raw = await apiClient<unknown>(
        `/platform/administrators?${params.toString()}`,
        { signal },
      );
      return listPlatformAdministratorsResponseSchema.parse(raw);
    },
    enabled,
    retry: false,
  });
}
