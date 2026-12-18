import { useTranslation } from "react-i18next";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "@/lib/auth-adapter";
import { normalizeInternalReturnPath } from "@/lib/native-links";

interface AuthGuardProps {
  children: React.ReactNode;
}

/**
 * AuthGuard — minimal route protection for React Router.
 *
 * Behavior:
 * - isInitializing → loading state
 * - unauthenticated → redirect to /login
 * - authenticated → render children
 *
 * Does NOT check application bootstrap state (GET /api/v1/me).
 * That is handled by useMeBootstrap within protected content.
 * Backend remains authoritative for all authorization.
 */
export function AuthGuard({ children }: AuthGuardProps): React.JSX.Element {
  const { t } = useTranslation("common");
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">{t("loading")}</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

/**
 * PublicGuard — redirect authenticated users away from login/public routes.
 *
 * If user is already authenticated and visits /login, redirect to /.
 */
export function PublicGuard({ children }: AuthGuardProps): React.JSX.Element {
  const { t } = useTranslation("common");
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">{t("loading")}</p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    const locationState = location.state as {
      from?: { pathname?: unknown };
      nativeDeepLinkFallback?: unknown;
    } | null;
    const from = locationState?.from?.pathname;
    const returnPath = normalizeInternalReturnPath(from) ?? "/";
    return (
      <Navigate
        to={returnPath}
        replace
        state={
          locationState?.nativeDeepLinkFallback === true
            ? { nativeDeepLinkFallback: true }
            : undefined
        }
      />
    );
  }

  return <>{children}</>;
}
