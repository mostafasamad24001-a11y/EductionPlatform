import type { ReactNode } from "react";
import type { PermissionKey } from "@education-template/shared";
import { useAuthorization } from "./use-authorization";

/**
 * PermissionGuard — frontend-only authorization gating.
 *
 * UX improvement layer — NOT a security boundary.
 * Backend requireIdentity / requireTenant / requireAuthorization / requirePermission
 * remain the sole authorization authority on every request.
 *
 * Fail-closed behavior:
 * - authorization loading → render fallback (default: nothing)
 * - authorization error → render fallback (default: nothing)
 * - permission denied → render fallback (default: nothing)
 * - permission allowed → render children
 *
 * Accepts only canonical PermissionKey values — no arbitrary strings.
 */

type PermissionGuardProps = {
  readonly permission?: PermissionKey;
  readonly allOf?: readonly PermissionKey[];
  readonly anyOf?: readonly PermissionKey[];
  readonly fallback?: ReactNode;
  readonly children: ReactNode;
};

function hasPermission(
  authorization: {
    can: (p: PermissionKey) => boolean;
    canAll: (ps: readonly PermissionKey[]) => boolean;
    canAny: (ps: readonly PermissionKey[]) => boolean;
    isLoading: boolean;
    isError: boolean;
  },
  props: Pick<PermissionGuardProps, "permission" | "allOf" | "anyOf">,
): boolean {
  if (authorization.isLoading || authorization.isError) return false;

  if (props.permission !== undefined) {
    return authorization.can(props.permission);
  }
  if (props.allOf !== undefined) {
    return authorization.canAll(props.allOf);
  }
  if (props.anyOf !== undefined) {
    return authorization.canAny(props.anyOf);
  }

  // No authorization rule provided — fail closed
  return false;
}

export function PermissionGuard({
  permission,
  allOf,
  anyOf,
  fallback = null,
  children,
}: PermissionGuardProps): React.JSX.Element {
  const authorization = useAuthorization();

  const allowed = hasPermission(authorization, { permission, allOf, anyOf });

  return allowed ? <>{children}</> : <>{fallback}</>;
}
