import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import {
  InstitutionProvider,
  useInstitution,
} from "@/features/institutions/InstitutionProvider";
import { AuthenticatedLocaleBoundary } from "@/features/localization/authenticated-locale-boundary";
import { InstitutionSettingsProvider } from "@/features/institution-settings/institution-settings";
import { AppShell } from "./AppShell";
import { RealtimeCoordinator } from "./RealtimeCoordinator";
import { PageLoadingState } from "./ux-states";
import { NativeFileIdentityBoundary } from "@/lib/native-file-identity-boundary";

/**
 * AuthenticatedLayout — the single authenticated layout route element.
 *
 * Responsibilities (preserved from previous per-route AuthenticatedApp):
 * - application bootstrap via useMeBootstrap (the route is wrapped by AuthGuard)
 * - blocked-account states
 * - InstitutionProvider for tenant selection
 * - renders AppShell once bootstrap AND institution selection are ready
 *
 * Nested routes render through AppShell's <Outlet />.
 */
export function AuthenticatedLayout(): React.JSX.Element {
  const { t } = useTranslation("common");
  const { isAuthenticated, logout } = useAuth();
  const { isLoading, isBlocked, blockedState, applicationUser } =
    useMeBootstrap(isAuthenticated);

  if (isLoading) {
    return <PageLoadingState label={t("loadingApp")} />;
  }

  if (!applicationUser) {
    return <PageLoadingState label={t("loadingApp")} />;
  }

  return (
    // InstitutionProvider wraps the locale boundary so that the effective
    // settings provider (which needs the selection) can sit ABOVE the
    // boundary: its layout effect must run after the boundary's, so the
    // tenant's language constraint always wins the first paint.
    <InstitutionProvider>
      <InstitutionSettingsProvider
        preferredLanguage={applicationUser.preferredLanguage ?? null}
      >
        <AuthenticatedLocaleBoundary applicationUser={applicationUser}>
          {isBlocked ? (
            <div className="state-page">
              <div className="state-panel">
                <div className="mx-auto mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--app-accent-soft)] text-[var(--app-ink)]" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <path d="M12 8v4m0 4h.01M4.8 19h14.4c1.2 0 1.95-1.3 1.35-2.34L13.35 4.2a1.56 1.56 0 0 0-2.7 0L3.45 16.66C2.85 17.7 3.6 19 4.8 19Z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <h1 className="state-title">
                  {t("accountUnavailable")}
                </h1>
                <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
                  {blockedState === "not_linked" && t("notLinked")}
                  {blockedState === "invited" && t("invited")}
                  {blockedState === "suspended" && t("suspended")}
                  {blockedState === "deactivated" && t("deactivated")}
                </p>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="auth-submit mt-7 w-full px-4 py-2 focus-visible:outline"
                >
                  {t("signOut")}
                </button>
              </div>
            </div>
          ) : (
            <InstitutionGate applicationUserId={applicationUser.id} />
          )}
        </AuthenticatedLocaleBoundary>
      </InstitutionSettingsProvider>
    </InstitutionProvider>
  );
}

/**
 * InstitutionGate — waits until institution selection has been validated,
 * then renders the AppShell. No shell renders before readiness.
 */
function InstitutionGate({
  applicationUserId,
}: {
  applicationUserId: string;
}): React.JSX.Element {
  const { t } = useTranslation("common");
  const { isReady, selectedInstitutionId } = useInstitution();

  if (!isReady) {
    return <PageLoadingState label={t("loadingInstitution")} />;
  }

  return (
    <>
      <NativeFileIdentityBoundary
        identity={`${applicationUserId}:${selectedInstitutionId ?? "none"}`}
      />
      {/* Listens for this tenant's freshness hints; renders nothing. */}
      <RealtimeCoordinator />
      <AppShell />
    </>
  );
}
