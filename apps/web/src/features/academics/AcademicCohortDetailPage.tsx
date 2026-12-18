import { useState } from "react";
import { useParams, Link, useNavigate } from "react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@/features/authorization";
import { useAcademicCohort, useDeleteAcademicCohort } from "./use-academic-cohorts";
import { useAcademicYears } from "./use-academic-years";
import { useAcademicPrograms } from "./use-academic-programs";
import { useAcademicLevels } from "./use-academic-levels";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "./AcademicErrorState";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";
import { mapAcademicError } from "./academic-error-map";
import { formatNumber } from "../localization/formatters";

const DASH = "—";

function nameMap(
  items: readonly { id: string; name: string }[] | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items ?? []) map.set(item.id, item.name);
  return map;
}

/**
 * AcademicCohortDetailPage — cohort info with foreign-key labels.
 * Cold architecture: bounded at exactly 4 bulk requests (cohort detail +
 * years + programs + levels). Parent cohort resolves ONLY if present in
 * already-available data; otherwise a neutral label is shown — never a
 * raw UUID, and no extra request is introduced.
 */
export function AcademicCohortDetailPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { cohortId } = useParams<{ cohortId: string }>();
  const navigate = useNavigate();
  const cohortQuery = useAcademicCohort(cohortId);
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();
  const deleteMutation = useDeleteAcademicCohort();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const handleDelete = async () => {
    if (!cohortId) return;
    await deleteMutation.mutateAsync(cohortId, {
      onSuccess: () => {
        void navigate("/academic/cohorts");
      },
    });
  };

  const yearNames = useMemo(
    () => nameMap(yearsQuery.data?.academicYears),
    [yearsQuery.data],
  );
  const programNames = useMemo(
    () => nameMap(programsQuery.data?.academicPrograms),
    [programsQuery.data],
  );
  const levelNames = useMemo(
    () => nameMap(levelsQuery.data?.academicLevels),
    [levelsQuery.data],
  );

  // Parent resolution uses only currently available data. The cohorts
  // bulk list is NOT loaded on this page, so an unresolved parent shows
  // a neutral placeholder instead of a raw UUID.
  const parentLabel = (() => {
    const parentId = cohortQuery.data?.parentCohortId;
    if (!parentId) return DASH;
    return DASH; // not resolvable without the cohorts list — neutral label
  })();

  const queries = [cohortQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  const resolveLabel = (
    map: Map<string, string>,
    id: string | null | undefined,
  ): string => (id ? (map.get(id) ?? DASH) : DASH);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={cohortQuery.data?.name ?? t("cohorts.fallback")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("cohorts.title"), to: "/academic/cohorts" },
          { label: cohortQuery.data?.name ?? t("cohorts.detail") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <div className="flex gap-2">
            <Link
              to={`/academic/cohorts/${cohortId}/edit`}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t("actions.edit")}
            </Link>
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="inline-flex items-center rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              {t("actions.delete")}
            </button>
          </div>
        </PermissionGuard>
      </AcademicPageHeader>

      {isPending ? (
        <AcademicLoadingState label={t("cohorts.loadingDetail")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
          notFoundTitle={t("cohorts.notFound")}
        />
      ) : cohortQuery.data ? (
        <section aria-label={t("cohorts.information")} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{cohortQuery.data.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.year")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{resolveLabel(yearNames, cohortQuery.data.academicYearId)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.program")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{resolveLabel(programNames, cohortQuery.data.academicProgramId)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.level")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{resolveLabel(levelNames, cohortQuery.data.academicLevelId)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.parentCohort")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{parentLabel}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.capacity")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{cohortQuery.data.capacity === null ? DASH : formatNumber(cohortQuery.data.capacity)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</dt>
              <dd className="mt-1"><AcademicStatusBadge status={cohortQuery.data.status} /></dd>
            </div>
          </dl>
        </section>
      ) : null}

      {cohortQuery.data && (
        <PermissionGuard permission="academics.manage">
          <Link
            className="academic-admin-secondary-button"
            to={`/academic/participation/enrollments?cohortId=${encodeURIComponent(cohortQuery.data.id)}`}
          >
            {t("cohorts.manageEnrollments")}
          </Link>
        </PermissionGuard>
      )}

      <p className="mt-6 text-sm text-gray-500">
        <Link to="/academic/cohorts" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("cohorts.back")}
        </Link>
      </p>

      <AcademicDeleteDialog
        open={deleteOpen}
        resourceName={cohortQuery.data?.name ?? t("cohorts.resourceFallback")}
        pending={deleteMutation.isPending}
        errorMessage={deleteMutation.error ? mapAcademicError(deleteMutation.error) : null}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
