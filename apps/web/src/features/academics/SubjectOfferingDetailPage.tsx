import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router";
import { useMemo } from "react";
import { PermissionGuard } from "@/features/authorization";
import { useSubjectOffering, useDeleteSubjectOffering } from "./use-subject-offerings";
import { useSubjects } from "./use-subjects";
import { useAcademicTerms } from "./use-academic-terms";
import { useAcademicCohorts } from "./use-academic-cohorts";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "./AcademicErrorState";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";
import { mapAcademicError } from "./academic-error-map";

const DASH = "—";

function nameMap(
  items: readonly { id: string; name: string }[] | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items ?? []) map.set(item.id, item.name);
  return map;
}

/**
 * SubjectOfferingDetailPage — offering info with foreign-key labels.
 * Cold architecture: bounded at exactly 4 bulk requests (offering detail +
 * subjects + terms + cohorts). No raw UUIDs in the UI.
 */
export function SubjectOfferingDetailPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { offeringId } = useParams<{ offeringId: string }>();
  const navigate = useNavigate();
  const offeringQuery = useSubjectOffering(offeringId);
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();
  const deleteMutation = useDeleteSubjectOffering();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const handleDelete = async () => {
    if (!offeringId) return;
    await deleteMutation.mutateAsync(offeringId, {
      onSuccess: () => {
        void navigate("/academic/offerings");
      },
    });
  };

  const subjectNames = useMemo(
    () => nameMap(subjectsQuery.data?.subjects),
    [subjectsQuery.data],
  );
  const termNames = useMemo(
    () => nameMap(termsQuery.data?.academicTerms),
    [termsQuery.data],
  );
  const cohortNames = useMemo(
    () => nameMap(cohortsQuery.data?.academicCohorts),
    [cohortsQuery.data],
  );

  const queries = [offeringQuery, subjectsQuery, termsQuery, cohortsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  const resolveLabel = (
    map: Map<string, string>,
    id: string | undefined,
  ): string => (id ? (map.get(id) ?? DASH) : DASH);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={
          resolveLabel(subjectNames, offeringQuery.data?.subjectId) !== DASH
            ? t("offerings.titleWithSubject", {
                subject: resolveLabel(subjectNames, offeringQuery.data?.subjectId),
              })
            : t("offerings.fallback")
        }
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("offerings.title"), to: "/academic/offerings" },
          { label: t("offerings.detail") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <div className="flex gap-2">
            <Link
              to={`/academic/offerings/${offeringId}/edit`}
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
        <AcademicLoadingState label={t("offerings.loadingDetail")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
          notFoundTitle={t("offerings.notFound")}
        />
      ) : offeringQuery.data ? (
        <section aria-label={t("offerings.information")} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.subject")}</dt>
              <dd className="mt-1 text-sm text-gray-900">
                <Link className="academic-admin-inline-link" to={`/academic/subjects/${offeringQuery.data.subjectId}`}>
                  {resolveLabel(subjectNames, offeringQuery.data.subjectId)}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.term")}</dt>
              <dd className="mt-1 text-sm text-gray-900">
                {resolveLabel(termNames, offeringQuery.data.academicTermId)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.cohort")}</dt>
              <dd className="mt-1 text-sm text-gray-900">
                {resolveLabel(cohortNames, offeringQuery.data.academicCohortId)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</dt>
              <dd className="mt-1"><AcademicStatusBadge status={offeringQuery.data.status} /></dd>
            </div>
          </dl>
        </section>
      ) : null}

      <p className="mt-6 text-sm text-gray-500">
        <Link to="/academic/offerings" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("offerings.back")}
        </Link>
      </p>

      <AcademicDeleteDialog
        open={deleteOpen}
        resourceName={
          resolveLabel(subjectNames, offeringQuery.data?.subjectId) !== DASH
            ? t("offerings.resourceWithSubject", {
                subject: resolveLabel(subjectNames, offeringQuery.data?.subjectId),
              })
            : t("offerings.resourceFallback")
        }
        pending={deleteMutation.isPending}
        errorMessage={deleteMutation.error ? mapAcademicError(deleteMutation.error) : null}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
