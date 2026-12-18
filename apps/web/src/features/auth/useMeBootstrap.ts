import { useQuery } from "@tanstack/react-query";
import { meKeys } from "./me-keys";
import { apiClient, ApiClientError } from "@/lib/api-client";

/**
 * Application user data from GET /api/v1/me.
 * Identity-only — no memberships, roles, permissions, or institution data.
 */
export interface ApplicationUser {
  id: string;
  email: string;
  displayName: string;
  preferredLanguage: string;
  status: "active" | "invited" | "suspended" | "deactivated";
}

interface MeResponse {
  user: ApplicationUser;
}

/**
 * Account state after Supabase session exists but application bootstrap fails.
 * These are permanent states — not transient network failures.
 */
export type AccountBlockedState =
  | "not_linked"
  | "invited"
  | "suspended"
  | "deactivated"
  | null;

/**
 * useMeBootstrap — fetch GET /api/v1/me using TanStack Query.
 *
 * Only runs when isAuthenticated is true (Supabase session exists).
 * Handles backend auth errors as permanent account-state conditions.
 *
 * Returns:
 * - applicationUser: the /me response data
 * - isLoading: initial fetch in progress
 * - isBlocked: permanent account state preventing application access
 * - blockedState: the specific blocked reason
 * - refetch: manual refetch trigger
 */
export function useMeBootstrap(isAuthenticated: boolean): {
  applicationUser: ApplicationUser | null;
  isLoading: boolean;
  isBlocked: boolean;
  blockedState: AccountBlockedState;
  refetch: () => void;
} {
  const query = useQuery<MeResponse, ApiClientError>({
    queryKey: meKeys.self,
    queryFn: ({ signal }) => apiClient<MeResponse>("/me", { signal }),
    enabled: isAuthenticated,
    retry: false,
    staleTime: 30_000,
  });

  // Determine blocked state from error
  let blockedState: AccountBlockedState = null;
  if (query.error) {
    const code = query.error.code;
    if (code === "ACCOUNT_NOT_LINKED") {
      blockedState = "not_linked";
    } else if (code === "ACCOUNT_INVITED") {
      blockedState = "invited";
    } else if (code === "ACCOUNT_SUSPENDED") {
      blockedState = "suspended";
    } else if (code === "ACCOUNT_DEACTIVATED") {
      blockedState = "deactivated";
    }
  }

  return {
    applicationUser: query.data?.user ?? null,
    isLoading: query.isLoading,
    isBlocked: blockedState !== null,
    blockedState,
    refetch: query.refetch,
  };
}
