import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router";
import type { AcademicTermResponse } from "@education-template/shared";
import { useAcademicYear, useDeleteAcademicYear } from "./use-academic-years";
import { useAcademicTermsByYear, useDeleteAcademicTerm } from "./use-academic-terms";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";
import { PermissionGuard } from "@/features/authorization";
import { mapAcademicError } from "./academic-error-map";
import { formatAcademicDate } from "./format-date";
import { formatNumber } from "../localization/formatters";

function TermCard({ term }: { term: AcademicTermResponse }): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-900">{term.name}</p>
        <AcademicStatusBadge status={term.status} />
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {t("fields.sequence", { number: formatNumber(term.sequence) })}
      </p>
      <p className="mt-1 text-xs text-gray-500">
        {formatAcademicDate(term.startDate)} – {formatAcademicDate(term.endDate)}
      </p>
    </div>
  );
}

/**
 * AcademicYearDetailPage — year info + its terms (sequence ASC).
 * Cold architecture: exactly 2 requests (year detail + filtered terms).
 * Terms have NO separate route — they render inside year detail.
 */
export function AcademicYearDetailPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { yearId } = useParams<{ yearId: string }>();
  const navigate = useNavigate();
  const yearQuery = useAcademicYear(yearId);
  const termsQuery = useAcademicTermsByYear(yearId);
  const terms = termsQuery.data?.academicTerms;
  const deleteYearMutation = useDeleteAcademicYear();
  const deleteTermMutation = useDeleteAcademicTerm();
  const [yearDeleteOpen, setYearDeleteOpen] = useState(false);
  const [termDeleteTarget, setTermDeleteTarget] = useState<AcademicTermResponse | null>(null);

  const handleYearDelete = async () => {
    await deleteYearMutation.mutateAsync(yearId!);
    setYearDeleteOpen(false);
    navigate("/academic/years");
  };

  const handleTermDelete = async () => {
    if (!termDeleteTarget) return;
    await deleteTermMutation.mutateAsync({
      id: termDeleteTarget.id,
      academicYearId: termDeleteTarget.academicYearId,
    });
    setTermDeleteTarget(null);
  };

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={yearQuery.data?.name ?? t("year.title")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("navigation.years"), to: "/academic/years" },
          { label: yearQuery.data?.name ?? t("year.detail") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <div className="flex gap-2">
            <Link
              to={`/academic/years/${yearId}/edit`}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t("actions.edit")}
            </Link>
            <button
              type="button"
              onClick={() => setYearDeleteOpen(true)}
              className="inline-flex items-center rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              {t("actions.delete")}
            </button>
          </div>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicQueryState
        query={yearQuery}
        loadingLabel={t("year.loading")}
        notFoundTitle={t("year.notFound")}
      >
        {yearQuery.data && (
          <section aria-label={t("fields.yearInformation")} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{yearQuery.data.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.startDate")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{formatAcademicDate(yearQuery.data.startDate)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.endDate")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{formatAcademicDate(yearQuery.data.endDate)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</dt>
                <dd className="mt-1"><AcademicStatusBadge status={yearQuery.data.status} /></dd>
              </div>
            </dl>
          </section>
        )}
      </AcademicQueryState>

      <section aria-label={t("fields.terms")} className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">{t("fields.terms")}</h2>
          <PermissionGuard permission="academics.manage">
            <Link
              to={`/academic/years/${yearId}/terms/new`}
              className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t("year.addTerm")}
            </Link>
          </PermissionGuard>
        </div>
        <AcademicQueryState
          query={termsQuery}
          loadingLabel={t("year.loadingTerms")}
        >
          {terms && terms.length === 0 ? (
            <AcademicEmptyState
              title={t("year.noTerms")}
              description={t("year.termsDescription")}
            />
          ) : (
            <>
              {/* Desktop: semantic table */}
              <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
                <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.sequenceHeader")}</th>
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</th>
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.startDate")}</th>
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.endDate")}</th>
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                      <PermissionGuard permission="academics.manage">
                        <th scope="col" className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.actions")}</th>
                      </PermissionGuard>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {terms?.map((term) => (
                      <tr key={term.id}>
                        <td className="px-4 py-3 text-sm text-gray-700">{formatNumber(term.sequence)}</td>
                        <td className="px-4 py-3 text-sm font-medium text-gray-900">{term.name}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{formatAcademicDate(term.startDate)}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{formatAcademicDate(term.endDate)}</td>
                        <td className="px-4 py-3"><AcademicStatusBadge status={term.status} /></td>
                        <PermissionGuard permission="academics.manage">
                          <td className="px-4 py-3 text-end">
                            <div className="flex justify-end gap-2">
                              <Link
                                to={`/academic/years/${yearId}/terms/${term.id}/edit`}
                                className="text-sm text-blue-600 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                              >
                                {t("actions.edit")}
                              </Link>
                              <button
                                type="button"
                                onClick={() => setTermDeleteTarget(term)}
                                className="text-sm text-red-600 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"
                              >
                                {t("actions.delete")}
                              </button>
                            </div>
                          </td>
                        </PermissionGuard>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: cards */}
              <div className="space-y-3 md:hidden">
                {terms?.map((term) => <TermCard key={term.id} term={term} />)}
              </div>
            </>
          )}
        </AcademicQueryState>
      </section>

      <p className="mt-6 text-sm text-gray-500">
        <Link to="/academic/years" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("actions.backToYears")}
        </Link>
      </p>

      <AcademicDeleteDialog
        open={yearDeleteOpen}
        resourceName={yearQuery.data?.name ?? t("year.resourceFallback")}
        pending={deleteYearMutation.isPending}
        errorMessage={deleteYearMutation.error ? mapAcademicError(deleteYearMutation.error) : null}
        onConfirm={() => void handleYearDelete()}
        onCancel={() => setYearDeleteOpen(false)}
      />

      <AcademicDeleteDialog
        open={termDeleteTarget !== null}
        resourceName={termDeleteTarget?.name ?? t("year.termFallback")}
        pending={deleteTermMutation.isPending}
        errorMessage={deleteTermMutation.error ? mapAcademicError(deleteTermMutation.error) : null}
        onConfirm={() => void handleTermDelete()}
        onCancel={() => setTermDeleteTarget(null)}
      />
    </div>
  );
}
