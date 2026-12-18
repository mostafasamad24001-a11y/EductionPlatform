import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router";
import { PermissionGuard } from "@/features/authorization";
import { useSubject, useDeleteSubject } from "./use-subjects";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";
import { mapAcademicError } from "./academic-error-map";

const DASH = "—";

/**
 * AcademicSubjectDetailPage — self-contained subject info.
 * Cold architecture: exactly 1 request. NO unrelated composition.
 */
export function AcademicSubjectDetailPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { subjectId } = useParams<{ subjectId: string }>();
  const navigate = useNavigate();
  const subjectQuery = useSubject(subjectId);
  const deleteMutation = useDeleteSubject();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const handleDelete = async () => {
    if (!subjectId) return;
    await deleteMutation.mutateAsync(subjectId, {
      onSuccess: () => {
        void navigate("/academic/subjects");
      },
    });
  };

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={subjectQuery.data?.name ?? t("subjects.fallback")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("subjects.title"), to: "/academic/subjects" },
          { label: subjectQuery.data?.name ?? t("subjects.detail") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <div className="flex gap-2">
            <Link
              to={`/academic/subjects/${subjectId}/edit`}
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

      <AcademicQueryState
        query={subjectQuery}
        loadingLabel={t("subjects.loadingDetail")}
        notFoundTitle={t("subjects.notFound")}
      >
        {subjectQuery.data && (
          <section aria-label={t("subjects.information")} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.code")}</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {subjectQuery.data.code ?? DASH}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{subjectQuery.data.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.description")}</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {subjectQuery.data.description ?? DASH}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</dt>
                <dd className="mt-1"><AcademicStatusBadge status={subjectQuery.data.status} /></dd>
              </div>
            </dl>
          </section>
        )}
      </AcademicQueryState>

      {subjectQuery.data && (
        <Link
          className="academic-admin-secondary-button"
          to={`/academic/offerings?subjectId=${encodeURIComponent(subjectQuery.data.id)}`}
        >
          {t("subjects.viewOfferings")}
        </Link>
      )}

      <p className="mt-6 text-sm text-gray-500">
        <Link to="/academic/subjects" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("subjects.back")}
        </Link>
      </p>

      <AcademicDeleteDialog
        open={deleteOpen}
        resourceName={subjectQuery.data?.name ?? t("subjects.resourceFallback")}
        pending={deleteMutation.isPending}
        errorMessage={deleteMutation.error ? mapAcademicError(deleteMutation.error) : null}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
