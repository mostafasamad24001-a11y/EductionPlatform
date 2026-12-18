import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  revokePlatformAdministratorResponseSchema,
  type RevokePlatformAdministratorResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { platformAdminKeys } from "./platform-admin-keys";

export interface RevokePlatformAdministratorInput {
  platformAdministratorId: string;
}

/**
 * POST /api/v1/platform/administrators/:id/revoke — revoke access.
 *
 * Same precise invalidation as grant (plan §24.3): caller-scoped
 * administrators prefix only. Self-revoke and last-active revokes are
 * refused by the server (§8) and surfaced through `platform-admin-errors`.
 */
export function useRevokePlatformAdministrator() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const queryClient = useQueryClient();

  return useMutation<
    RevokePlatformAdministratorResponse,
    ApiClientError,
    RevokePlatformAdministratorInput
  >({
    mutationFn: async (input) => {
      const raw = await apiClient<unknown>(
        `/platform/administrators/${encodeURIComponent(
          input.platformAdministratorId,
        )}/revoke`,
        { method: "POST" },
      );
      return revokePlatformAdministratorResponseSchema.parse(raw);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: platformAdminKeys.administratorsRoot(applicationUserId),
      });
    },
  });
}
