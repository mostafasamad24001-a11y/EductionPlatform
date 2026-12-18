import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * Shared, privacy-safe presentation for asynchronous page and section states.
 * Decorative skeletons contain no user or server data.
 */
export function PageLoadingState({
  label,
  testId = "page-loading-state",
}: {
  label?: string;
  testId?: string;
}): React.JSX.Element {
  const { t } = useTranslation("common");
  const accessibleLabel = label ?? t("loading");

  return (
    <div
      className="state-page"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid={testId}
    >
      <div className="state-panel">
        <span className="sr-only">{accessibleLabel}</span>
        <div
          className="mx-auto mb-6 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--app-soft)]"
          aria-hidden="true"
        >
          <span className="h-3 w-3 animate-pulse rounded-full bg-[var(--institution-brand-primary)] motion-reduce:animate-none" />
        </div>
        <div
          className="mx-auto grid w-full max-w-xs gap-3"
          aria-hidden="true"
        >
          <div className="skeleton h-3 w-4/5 motion-reduce:animate-none" />
          <div className="skeleton h-3 w-full motion-reduce:animate-none" />
          <div className="skeleton h-3 w-3/5 motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}

export function SectionLoadingState({
  label,
}: {
  label?: string;
}): React.JSX.Element {
  const { t } = useTranslation("common");

  return (
    <div
      className="flex min-h-20 items-center justify-center gap-3 p-6 text-sm text-[var(--app-muted)]"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="section-loading-state"
    >
      <span
        className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--institution-brand-primary)] border-t-transparent motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span>{label ?? t("loading")}</span>
    </div>
  );
}

export function InlineErrorState({
  title,
  description,
  retryLabel,
  onRetry,
  children,
}: {
  title: string;
  description?: string;
  retryLabel?: string;
  onRetry?: () => void;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <section
      className="rounded-xl border border-red-200 bg-red-50 p-5 text-start"
      role="alert"
      data-testid="inline-error-state"
    >
      <h2 className="text-sm font-semibold text-red-900">{title}</h2>
      {description ? (
        <p className="mt-1 text-sm leading-6 text-red-800">{description}</p>
      ) : null}
      {children}
      {onRetry && retryLabel ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-900 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
        >
          {retryLabel}
        </button>
      ) : null}
    </section>
  );
}

export function NotFoundState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}): React.JSX.Element {
  return (
    <section
      className="rounded-xl border border-[var(--app-line)] bg-[var(--app-paper)] p-5 text-center"
      role="status"
      data-testid="not-found-state"
    >
      <h2 className="text-sm font-semibold text-[var(--app-ink)]">{title}</h2>
      {description ? (
        <p className="mt-1 text-sm leading-6 text-[var(--app-muted)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}): React.JSX.Element {
  return (
    <section
      className="rounded-xl border border-dashed border-[var(--app-line)] bg-[var(--app-paper)] p-6 text-center"
      role="status"
      data-testid="empty-state"
    >
      <h2 className="text-sm font-semibold text-[var(--app-ink)]">{title}</h2>
      {description ? (
        <p className="mt-1 text-sm leading-6 text-[var(--app-muted)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </section>
  );
}

export function NoResultsState({
  title,
  description,
  clearLabel,
  onClear,
}: {
  title: string;
  description?: string;
  clearLabel: string;
  onClear: () => void;
}): React.JSX.Element {
  return (
    <EmptyState
      title={title}
      description={description}
      action={
        <button
          type="button"
          onClick={onClear}
          className="rounded-lg border border-[var(--app-line)] px-3 py-2 text-sm font-semibold text-[var(--app-ink)] hover:bg-[var(--app-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--institution-brand-primary)]"
        >
          {clearLabel}
        </button>
      }
    />
  );
}
