import { useQuery } from "@tanstack/react-query";
import {
  listPlatformUsersResponseSchema,
  type ListPlatformUsersResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import {
  platformAdminKeys,
  type PlatformUserFilters,
} from "./platform-admin-keys";

/**
 * GET /api/v1/platform/users — read-only global user directory.
 *
 * Raw `apiClient` (no tenant wrapper), identity-scoped key, shared Zod parse.
 * The response is never persisted beyond the in-memory query cache: the
 * directory holds emails and membership counts, so there is no localStorage
 * or PWA cache layer here by design (Phase 3 — Prompt 5).
 */
export function usePlatformUsers(filters: PlatformUserFilters = {}) {
  const { isAuthenticated, isPasswordRecovery } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const enabled =
    isAuthenticated && !isPasswordRecovery && Boolean(applicationUserId);

  return useQuery<ListPlatformUsersResponse, ApiClientError>({
    queryKey: enabled
      ? platformAdminKeys.users(applicationUserId, filters)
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
        `/platform/users?${params.toString()}`,
        { signal },
      );
      return listPlatformUsersResponseSchema.parse(raw);
    },
    enabled,
    retry: false,
  });
}
