import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  grantPlatformAdministratorResponseSchema,
  type GrantPlatformAdministratorResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { platformAdminKeys } from "./platform-admin-keys";

export interface GrantPlatformAdministratorInput {
  applicationUserId: string;
}

/**
 * POST /api/v1/platform/administrators — grant or regrant (server decides).
 *
 * Precise invalidation (plan §24.3): only the CALLER-scoped administrators
 * prefix is invalidated. `platformAuthorizationKeys` is deliberately NOT
 * invalidated (no V1 endpoint can flip the caller's own discovery boolean)
 * and other identities are not touched (their keys are unenumerable; TanStack
 * `staleTime: 0` refetch-on-mount self-heals their lists).
 */
export function useGrantPlatformAdministrator() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const queryClient = useQueryClient();

  return useMutation<
    GrantPlatformAdministratorResponse,
    ApiClientError,
    GrantPlatformAdministratorInput
  >({
    mutationFn: async (input) => {
      const raw = await apiClient<unknown>("/platform/administrators", {
        method: "POST",
        body: { applicationUserId: input.applicationUserId },
      });
      return grantPlatformAdministratorResponseSchema.parse(raw);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: platformAdminKeys.administratorsRoot(applicationUserId),
      });
    },
  });
}
