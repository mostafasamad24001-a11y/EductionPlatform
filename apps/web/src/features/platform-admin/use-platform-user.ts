import { useQuery } from "@tanstack/react-query";
import {
  platformUserDetailResponseSchema,
  type PlatformUserDetailResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { platformAdminKeys } from "./platform-admin-keys";

/**
 * GET /api/v1/platform/users/:applicationUserId — read-only directory detail.
 *
 * Key includes the explicit target id (a resource id, not a tenant membership
 * dimension): platform admins may open any application user's cross-institution
 * membership overview.
 */
export function usePlatformUser(targetApplicationUserId: string) {
  const { isAuthenticated, isPasswordRecovery } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const enabled =
    isAuthenticated &&
    !isPasswordRecovery &&
    Boolean(applicationUserId) &&
    Boolean(targetApplicationUserId);

  return useQuery<PlatformUserDetailResponse, ApiClientError>({
    queryKey: enabled
      ? platformAdminKeys.userDetail(applicationUserId, targetApplicationUserId)
      : platformAdminKeys.all,
    queryFn: async ({ signal }) => {
      const raw = await apiClient<unknown>(
        `/platform/users/${encodeURIComponent(targetApplicationUserId)}`,
        { signal },
      );
      return platformUserDetailResponseSchema.parse(raw);
    },
    enabled,
    retry: false,
  });
}
