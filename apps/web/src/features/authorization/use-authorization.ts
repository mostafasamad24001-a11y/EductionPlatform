import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { tenantApiClient } from "@/lib/tenant-request";
import { ApiClientError } from "@/lib/api-client";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useAuth } from "@/lib/auth-adapter";
import {
  authorizationContextResponseSchema,
  type AuthorizationContextResponse,
  type PermissionKey,
} from "@education-template/shared";
import { authorizationKeys } from "./authorization-keys";

/**
 * Frontend authorization state.
 *
 * UX authorization awareness only â€” NOT a security boundary.
 * Backend remains the sole authorization authority on every request.
 */
interface AuthorizationState {
  /** Raw authorization context from backend (undefined while loading) */
  authorization: AuthorizationContextResponse | undefined;
  /** Role keys â€” display/informational metadata only */
  roles: readonly string[];
  /** Permission set â€” canonical PermissionKey values */
  permissions: ReadonlySet<PermissionKey>;
  /** True while authorization context is loading */
  isLoading: boolean;
  /** True if authorization fetch failed */
  isError: boolean;
  /** Error if authorization fetch failed */
  error: ApiClientError | null;
  /** Check if a single permission is present */
  can: (permission: PermissionKey) => boolean;
  /** Check if at least one permission is present */
  canAny: (permissions: readonly PermissionKey[]) => boolean;
  /** Check if all permissions are present (empty array returns false) */
  canAll: (permissions: readonly PermissionKey[]) => boolean;
  /** Invalidate and refetch the current authorization context */
  invalidateAuthorization: () => Promise<void>;
}

const EMPTY_PERMISSIONS: ReadonlySet<PermissionKey> = new Set();
const EMPTY_ROLES: readonly string[] = [];

/**
 * useAuthorization â€” frontend authorization context.
 *
 * Reads applicationUserId from the canonical /me query cache
 * (TanStack Query deduplicates â€” zero duplicate requests).
 * Reads selectedInstitutionId from the existing InstitutionProvider context.
 *
 * Runs GET /api/v1/me/authorization via tenantApiClient.
 * Validates response against shared Zod schema.
 *
 * Fail-closed: can(), canAny(), canAll() return false when:
 * - authorization not loaded yet
 * - authorization is loading
 * - authorization query errored
 * - authorization is disabled
 * - response validation failed
 */
export function useAuthorization(): AuthorizationState {
  const { isAuthenticated, isPasswordRecovery } = useAuth();
  const { selectedInstitutionId, isReady } = useInstitution();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const queryClient = useQueryClient();

  const applicationUserId = applicationUser?.id ?? "";
  const hasIdentity = Boolean(applicationUserId);
  const hasTenant = Boolean(selectedInstitutionId);

  const enabled =
    isAuthenticated &&
    hasIdentity &&
    hasTenant &&
    isReady &&
    !isPasswordRecovery;

  const query = useQuery<AuthorizationContextResponse, ApiClientError>({
    queryKey: enabled
      ? authorizationKeys.context(applicationUserId, selectedInstitutionId!)
      : authorizationKeys.all,
    queryFn: async ({ signal }) => {
      const raw = await tenantApiClient<{
        institutionId: string;
        membershipId: string;
        roles: string[];
        permissions: string[];
      }>("/me/authorization", selectedInstitutionId!, { signal });

      // Runtime validation against shared schema â€” fail closed on invalid data
      return authorizationContextResponseSchema.parse(raw);
    },
    enabled,
    staleTime: 60_000,
  });

  const permissions = useMemo(() => {
    if (!query.data) return EMPTY_PERMISSIONS;
    return new Set(query.data.permissions);
  }, [query.data]);

  const roles = query.data?.roles ?? EMPTY_ROLES;

  const can = useCallback(
    (permission: PermissionKey): boolean => {
      if (!query.data) return false;
      return permissions.has(permission);
    },
    [query.data, permissions],
  );

  const canAny = useCallback(
    (permissionList: readonly PermissionKey[]): boolean => {
      if (permissionList.length === 0) return false;
      if (!query.data) return false;
      return permissionList.some((p) => permissions.has(p));
    },
    [query.data, permissions],
  );

  const canAll = useCallback(
    (permissionList: readonly PermissionKey[]): boolean => {
      if (permissionList.length === 0) return false;
      if (!query.data) return false;
      return permissionList.every((p) => permissions.has(p));
    },
    [query.data, permissions],
  );

  const invalidateAuthorization = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: authorizationKeys.all,
    });
  }, [queryClient]);

  return {
    authorization: query.data,
    roles,
    permissions,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    can,
    canAny,
    canAll,
    invalidateAuthorization,
  };
}
