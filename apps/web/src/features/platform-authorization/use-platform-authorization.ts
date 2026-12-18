import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useAuth } from "@/lib/auth-adapter";
import {
  platformAuthorizationResponseSchema,
  type PlatformAuthorizationResponse,
} from "@education-template/shared";
import { platformAuthorizationKeys } from "./platform-authorization-keys";

/**
 * usePlatformAuthorization â€” frontend platform admin status.
 *
 * UX authorization awareness only â€” NOT a security boundary.
 * Backend remains the sole authorization authority on every request.
 *
 * Reads applicationUserId from the canonical /me query cache
 * (TanStack Query deduplicates â€” zero duplicate requests).
 *
 * Runs GET /api/v1/me/platform-authorization via apiClient.
 * Validates response against shared Zod schema.
 *
 * Fail-closed: isPlatformAdmin returns false when:
 * - authorization not loaded yet
 * - authorization is loading
 * - authorization query errored
 * - authorization is disabled
 * - response validation failed
 */
export function usePlatformAuthorization() {
  const { isAuthenticated, isPasswordRecovery } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const queryClient = useQueryClient();

  const applicationUserId = applicationUser?.id ?? "";
  const hasIdentity = Boolean(applicationUserId);

  const enabled =
    isAuthenticated &&
    hasIdentity &&
    !isPasswordRecovery;

  const query = useQuery<PlatformAuthorizationResponse, ApiClientError>({
    queryKey: enabled
      ? platformAuthorizationKeys.context(applicationUserId)
      : platformAuthorizationKeys.all,
    queryFn: async ({ signal }) => {
      const raw = await apiClient<PlatformAuthorizationResponse>(
        "/me/platform-authorization",
        { signal },
      );

      return platformAuthorizationResponseSchema.parse(raw);
    },
    enabled,
    staleTime: 30_000,
  });

  const isPlatformAdmin = useMemo(() => {
    if (!query.data) return false;
    return query.data.isPlatformAdmin;
  }, [query.data]);

  const invalidatePlatformAuthorization = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: platformAuthorizationKeys.all,
    });
  }, [queryClient]);

  return {
    isPlatformAdmin,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    invalidatePlatformAuthorization,
  };
}