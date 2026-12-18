import { Component, Suspense, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import i18n from "i18next";
import { useTranslation } from "react-i18next";
import {
  attemptChunkRecovery,
  isChunkLoadError,
} from "./chunk-recovery";
import { reloadApplication } from "./reload";
import { PageLoadingState } from "./ux-states";

type FailurePhase = "reloading" | "offline" | "chunk" | "generic";

/**
 * RouteLoading â€” the single Suspense fallback for lazy route chunks.
 */
export function RouteLoading(): React.JSX.Element {
  const { t } = useTranslation("common");
  return <PageLoadingState label={t("loading")} testId="route-loading" />;
}

/**
 * RouteFailureFallback â€” safe route-level failure UI.
 *
 * Renders only localized copy and controls. It never renders error objects,
 * stack traces, tokens, CSRF values, raw exception paths, or component names.
 */
export function RouteFailureFallback({
  phase,
  onRetry,
}: {
  phase: FailurePhase;
  onRetry?: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("common");

  if (phase === "reloading") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="route-fallback"
        data-phase="reloading"
        className="state-inline"
      >
        <div className="state-panel">
          <div className="mx-auto mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--app-soft)]">
            <span className="h-3 w-3 animate-pulse rounded-full bg-[var(--institution-brand-primary)]" />
          </div>
          <p className="text-sm font-semibold text-[var(--app-ink)]">{t("loadingApp")}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      data-testid="route-fallback"
      data-phase={phase}
      className="state-inline"
    >
      <div className="state-panel">
        <h1 className="state-title">{t("error")}</h1>
        {phase === "chunk" && (
          <p className="mt-2 text-sm text-gray-600">{t("routeLoadFailed")}</p>
        )}
        {phase === "offline" && (
          <p className="mt-2 text-sm text-gray-600">{t("routeOffline")}</p>
        )}
        <div className="mt-4 flex items-center justify-center gap-3">
          {phase === "generic" && onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t("retry")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => reloadApplication()}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {t("reload")}
          </button>
          <Link
            to="/"
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            {t("goHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}

interface RouteErrorBoundaryProps {
  /** Route identifier for safe logs â€” the current pathname only. */
  routeId: string;
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  phase: FailurePhase | null;
}

/**
 * RouteErrorBoundary â€” catches render errors of one route (including failed
 * lazy chunk imports), preserves the shell, and performs guarded chunk
 * recovery. Never renders raw error content.
 */
export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  override state: RouteErrorBoundaryState = { phase: null };

  static getDerivedStateFromError(error: unknown): RouteErrorBoundaryState {
    return { phase: isChunkLoadError(error) ? "chunk" : "generic" };
  }

  override componentDidCatch(error: unknown): void {
    console.error("[route-error-boundary]", {
      routeId: this.props.routeId,
      name: error instanceof Error ? error.name : typeof error,
    });

    if (isChunkLoadError(error)) {
      const action = attemptChunkRecovery();
      this.setState({
        phase:
          action === "reloaded"
            ? "reloading"
            : action === "offline"
              ? "offline"
              : "chunk",
      });
    }
  }

  override render(): ReactNode {
    if (this.state.phase === null) return this.props.children;
    return (
      <RouteFailureFallback
        phase={this.state.phase}
        onRetry={() => this.setState({ phase: null })}
      />
    );
  }
}

/**
 * RouteBoundary â€” Suspense + error boundary for a single route.
 *
 * Keyed by pathname so navigation away from a failed route resets the error
 * state and the next route renders from a clean boundary (requirement: a
 * failed route must not poison subsequent navigations).
 */
export function RouteBoundary({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const location = useLocation();
  return (
    <RouteErrorBoundary key={location.pathname} routeId={location.pathname}>
      <Suspense fallback={<RouteLoading />}>{children}</Suspense>
    </RouteErrorBoundary>
  );
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

/**
 * AppErrorBoundary â€” outermost safety net for the application root.
 *
 * Sits above every provider, so it also catches provider failures (router,
 * query client, localization, auth) that happen outside route rendering.
 * The fallback is rendered without React context: it reads the initialized
 * i18next instance directly and never exposes error details.
 */
export class AppErrorBoundary extends Component<
  { children: ReactNode },
  AppErrorBoundaryState
> {
  override state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error("[app-error-boundary]", {
      name: error instanceof Error ? error.name : typeof error,
    });
  }

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        role="alert"
        data-testid="app-error-boundary"
        className="state-page"
      >
        <div className="state-panel">
          <h1 className="state-title">
            {i18n.t("common:error")}
          </h1>
          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {i18n.t("common:retry")}
            </button>
            <button
              type="button"
              onClick={() => reloadApplication()}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
            >
              {i18n.t("common:reload")}
            </button>
            <a
              href="/"
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
            >
              {i18n.t("common:goHome")}
            </a>
          </div>
        </div>
      </div>
    );
  }
}
