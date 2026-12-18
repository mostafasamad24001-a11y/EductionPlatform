import type { UseQueryResult } from "@tanstack/react-query";
import { AcademicErrorState, AcademicLoadingState } from "./AcademicErrorState";

/**
 * AcademicQueryState — shared pending/error renderer for academic queries.
 * Empty-state decisions stay with each page (resource-specific copy).
 * While pending, children are never rendered — stale wrong-tenant data
 * cannot leak through.
 */
export function AcademicQueryState<TData>({
  query,
  loadingLabel,
  notFoundTitle,
  children,
}: {
  query: UseQueryResult<TData>;
  loadingLabel?: string;
  notFoundTitle?: string;
  children?: React.ReactNode;
}): React.JSX.Element | null {
  if (query.isPending) {
    return <AcademicLoadingState label={loadingLabel} />;
  }
  if (query.isError) {
    return (
      <AcademicErrorState
        error={query.error}
        onRetry={() => void query.refetch()}
        notFoundTitle={notFoundTitle}
      />
    );
  }
  return children ? <>{children}</> : null;
}
