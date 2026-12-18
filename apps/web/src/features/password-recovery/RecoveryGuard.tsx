import { useMemo, useEffect, useState, useCallback } from "react";
import { Navigate } from "react-router";
import { useAuth } from "@/lib/auth-adapter";

/**
 * Recovery marker in sessionStorage — DENY signal only.
 * Value "1" means the SDK decoded an access token fragment at some point
 * during this page load, but we must still verify the auth-adapter state
 * before allowing password update.
 */
const RECOVERY_MARKER_KEY = "education-template:recovery-pending";

/**
 * RecoveryGuard — 5-state guard for the /reset-password route.
 *
 * States:
 *   1. INITIALIZING — SDK not ready yet, show spinner
 *   2. ACTIVE_RECOVERY — PASSWORD_RECOVERY event confirmed, allow children
 *   3. STALE_RECOVERY — session restored + marker present + no live event
 *   4. ORDINARY_SESSION — signed-in user, no recovery context
 *   5. INVALID_RECOVERY — no session, no recovery context
 *
 * Authority: isPasswordRecovery from auth-adapter is the SOLE entry into
 * ACTIVE_RECOVERY. The sessionStorage marker is a DENY signal only.
 *
 * Stale recovery cleanup:
 *   When session exists + marker present + no PASSWORD_RECOVERY event,
 *   the guard signs out locally, clears the marker, and redirects to
 *   /forgot-password to request a new reset link.
 */
export function RecoveryGuard({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { isAuthenticated, isInitializing, isPasswordRecovery, logout } =
    useAuth();
  const [isCleaningUp, setIsCleaningUp] = useState(false);

  const hasMarker = useMemo(() => {
    try {
      return sessionStorage.getItem(RECOVERY_MARKER_KEY) === "1";
    } catch {
      return false;
    }
  }, []);

  // Stale recovery cleanup: sign out + clear marker
  const clearStaleRecovery = useCallback(async () => {
    try {
      sessionStorage.removeItem(RECOVERY_MARKER_KEY);
    } catch {
      // ignore
    }
    await logout();
    setIsCleaningUp(true);
  }, [logout]);

  useEffect(() => {
    if (!isInitializing && isAuthenticated && hasMarker && !isPasswordRecovery) {
      void clearStaleRecovery();
    }
  }, [isInitializing, isAuthenticated, hasMarker, isPasswordRecovery, clearStaleRecovery]);

  if (isInitializing || isCleaningUp) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">
            {isCleaningUp
              ? "Cleaning up stale recovery session…"
              : "Verifying recovery link…"}
          </p>
        </div>
      </div>
    );
  }

  // ACTIVE_RECOVERY: auth-adapter confirmed PASSWORD_RECOVERY event
  if (isPasswordRecovery) {
    return <>{children}</>;
  }

  // STALE_RECOVERY: session exists + marker present but no PASSWORD_RECOVERY
  // (cleanup already triggered via effect above; redirect after sign-out)
  if (isAuthenticated && hasMarker) {
    return (
      <Navigate
        to="/forgot-password"
        replace
        state={{ reason: "stale-recovery" }}
      />
    );
  }

  // ORDINARY_SESSION: signed-in user, no recovery context → deny, no sign-out
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  // INVALID_RECOVERY: no session, no recovery context → request new link
  return (
    <Navigate
      to="/forgot-password"
      replace
      state={{ reason: "invalid-recovery" }}
    />
  );
}
