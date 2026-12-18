import { useMutation, useQueryClient } from "@tanstack/react-query";
import { meKeys } from "@/features/auth/me-keys";
import { apiClient } from "@/lib/api-client";
import type { ActivateAccountResponse } from "@education-template/shared";

/**
 * Activation mutation result on success.
 */
export interface ActivationSuccess {
  readonly status: "success";
  readonly data: ActivateAccountResponse;
}

/**
 * useActivateAccount — mutation hook for POST /api/v1/account/activate.
 *
 * Uses the existing apiClient which injects Bearer token at request time.
 * Does NOT include X-Institution-Id header (activation is pre-tenant).
 *
 * On success:
 * - invalidates the meKeys family (identity + institutions)
 * - returns success result
 *
 * On error:
 * - throws so TanStack Query isError / error state is set
 * - consumer catches and maps error.code via getActivationErrorInfo()
 */
export function useActivateAccount() {
  const queryClient = useQueryClient();

  return useMutation<ActivationSuccess, Error, { token: string }>({
    mutationFn: async ({ token }) => {
      const data = await apiClient<ActivateAccountResponse>(
        "/account/activate",
        {
          method: "POST",
          body: { token },
        },
      );
      return { status: "success", data };
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: meKeys.all });
      await queryClient.invalidateQueries({ queryKey: meKeys.institutions });
    },
  });
}
