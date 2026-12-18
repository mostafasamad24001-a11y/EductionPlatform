import { useQuery } from "@tanstack/react-query";
import {
  platformInstitutionDetailResponseSchema,
  type PlatformInstitutionDetailResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { platformAdminKeys } from "./platform-admin-keys";

/**
 * GET /api/v1/platform/institutions/:institutionId — read-only detail.
 *
 * Key includes the explicit `institutionId` (a resource id, not a tenant
 * membership dimension): platform admins may open any institution.
 */
export function usePlatformInstitution(institutionId: string) {
  const { isAuthenticated, isPasswordRecovery } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const enabled =
    isAuthenticated &&
    !isPasswordRecovery &&
    Boolean(applicationUserId) &&
    Boolean(institutionId);

  return useQuery<PlatformInstitutionDetailResponse, ApiClientError>({
    queryKey: enabled
      ? platformAdminKeys.institutionDetail(applicationUserId, institutionId)
      : platformAdminKeys.all,
    queryFn: async ({ signal }) => {
      const raw = await apiClient<unknown>(
        `/platform/institutions/${encodeURIComponent(institutionId)}`,
        { signal },
      );
      return platformInstitutionDetailResponseSchema.parse(raw);
    },
    enabled,
    retry: false,
  });
}
