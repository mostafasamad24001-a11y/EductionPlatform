import { ReactNode } from "react";
import { usePlatformAuthorization } from "./use-platform-authorization";

/**
 * PlatformAdminGuard — gate content based on platform admin status.
 *
 * Frontend guard remains UX only.
 * Every platform API remains protected by backend requirePlatformAdmin.
 *
 * No caller-supplied authority override.
 * Reads usePlatformAuthorization() internally.
 */
interface PlatformAdminGuardProps {
  /** Rendered when user lacks platform admin authority */
  fallback?: ReactNode;
  /** Rendered when user has platform admin authority */
  children: ReactNode;
}

export function PlatformAdminGuard({
  fallback = null,
  children,
}: PlatformAdminGuardProps): React.JSX.Element {
  const { isPlatformAdmin, isLoading, isError } = usePlatformAuthorization();

  if (isLoading || isError) {
    return <>{fallback}</>;
  }

  if (!isPlatformAdmin) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}