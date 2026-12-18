import { ApiClientError } from "@/lib/api-client";
import { useTranslation } from "react-i18next";
import {
  InlineErrorState,
  NotFoundState,
  SectionLoadingState,
} from "@/app/ux-states";

/**
 * AcademicErrorState — inline error state with retry for read pages.
 * Not toast-only. A 404 from a detail fetch renders a not-found variant.
 */
export function AcademicErrorState({
  error,
  onRetry,
  notFoundTitle,
}: {
  error: unknown;
  onRetry: () => void;
  notFoundTitle?: string;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  if (error instanceof ApiClientError && error.status === 404) {
    return (
      <NotFoundState
        title={notFoundTitle ?? t("query.notFoundTitle")}
        description={t("query.notFoundDescription")}
      />
    );
  }

  return (
    <InlineErrorState
      title={t("query.errorTitle")}
      description={t("query.errorDescription")}
      retryLabel={t("actions.retry")}
      onRetry={onRetry}
    />
  );
}

/** Small academic-local loading renderer (spinner + label). */
export function AcademicLoadingState({
  label,
}: {
  label?: string;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return <SectionLoadingState label={label ?? t("query.loading")} />;
}
