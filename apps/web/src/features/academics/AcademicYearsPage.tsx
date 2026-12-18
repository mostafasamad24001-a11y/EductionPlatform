import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { AcademicYearResponse } from "@education-template/shared";
import { useAcademicYears } from "./use-academic-years";
import { useCurrentAcademicYear } from "./use-academic-context";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicListToolbar } from "./AcademicListToolbar";
import { PermissionGuard } from "@/features/authorization";
import { formatAcademicDate } from "./format-date";

function YearCard({ year, isCurrent }: { year: AcademicYearResponse; isCurrent: boolean }): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <Link
      to={`/academic/years/${year.id}`}
      className={`academic-admin-record ${isCurrent ? "is-current" : ""}`}
    >
      <span className="academic-admin-record-mark" aria-hidden="true">{isCurrent ? "✓" : "◷"}</span>
      <span className="academic-admin-record-copy">
        <span className="academic-admin-record-title">{year.name}</span>
        <span className="academic-admin-record-meta">{formatAcademicDate(year.startDate)} – {formatAcademicDate(year.endDate)}</span>
      </span>
      <span className="academic-admin-record-badges">
        {isCurrent && <span className="academic-admin-current-badge">{t("years.currentLabel")}</span>}
        <AcademicStatusBadge status={year.status} />
      </span>
    </Link>
  );
}

/**
 * AcademicYearsPage — read-only list (backend order: start_date DESC),
 * plus the canonical current-year endpoint used for an explicit current badge.
 */
export function AcademicYearsPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const yearsQuery = useAcademicYears();
  const currentYearQuery = useCurrentAcademicYear();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">("all");
  const years = yearsQuery.data?.academicYears;
  const currentYear = currentYearQuery.data;
  const filteredYears = useMemo(() => (years ?? []).filter((year) => {
    const matchesStatus = statusFilter === "all" || year.status === statusFilter;
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query || `${year.name} ${year.startDate} ${year.endDate}`.toLocaleLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  }), [years, search, statusFilter]);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("years.title")}
        description={t("years.description")}
        breadcrumbs={[{ label: t("navigation.academic"), to: "/academic" }, { label: t("navigation.years") }]}
      >
        <PermissionGuard permission="academics.manage">
          <div className="academic-admin-header-actions">
            <Link to="/academic/years/rollover" className="academic-admin-secondary-button">{t("years.rolloverAction")}</Link>
            <Link to="/academic/years/new" className="academic-admin-primary-button">{t("years.create")}</Link>
          </div>
        </PermissionGuard>
      </AcademicPageHeader>

      {currentYear && (
        <section className="academic-current-year-panel" aria-label={t("years.currentLabel")}>
          <span className="academic-current-year-icon" aria-hidden="true">✓</span>
          <div>
            <span>{t("years.currentLabel")}</span>
            <strong dir="auto">{currentYear.name}</strong>
            <small>{formatAcademicDate(currentYear.startDate)} – {formatAcademicDate(currentYear.endDate)}</small>
          </div>
          <Link to={`/academic/years/${currentYear.id}`}>{t("year.detail")}</Link>
        </section>
      )}
      {!currentYear && currentYearQuery.isSuccess && (
        <section className="academic-current-year-panel is-unset" role="status">
          <span className="academic-current-year-icon" aria-hidden="true">!</span>
          <div>
            <span>{t("years.currentUnavailable")}</span>
            <strong>{t("years.noCurrentYear")}</strong>
          </div>
        </section>
      )}
      {currentYearQuery.isError && yearsQuery.isSuccess && (
        <div className="academic-current-year-error" role="alert">
          <span>{t("years.currentCouldNotLoad")}</span>
          <button type="button" onClick={() => void currentYearQuery.refetch()}>{t("actions.retry")}</button>
        </div>
      )}

      <AcademicListToolbar
        label={t("years.search")}
        placeholder={t("years.searchPlaceholder")}
        value={search}
        onChange={setSearch}
      >
        <label className="academic-admin-filter">
          <span>{t("years.statusFilter")}</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
            <option value="all">{t("years.statusAll")}</option>
            <option value="active">{t("years.statusActive")}</option>
            <option value="archived">{t("years.statusArchived")}</option>
          </select>
        </label>
      </AcademicListToolbar>

      <AcademicQueryState
        query={yearsQuery}
        loadingLabel={t("years.loading")}
      >
        {years && years.length === 0 ? (
          <AcademicEmptyState
            title={t("years.emptyTitle")}
            description={t("years.emptyDescription")}
          />
        ) : filteredYears.length === 0 ? (
          <AcademicEmptyState title={t("years.noSearchResults")} />
        ) : (
          <>
            {/* Desktop: semantic table */}
            <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
              <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</th>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.startDate")}</th>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.endDate")}</th>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                    {filteredYears.map((year) => (
                    <tr key={year.id} className={year.id === currentYear?.id ? "is-current" : ""}>
                      <td className="px-4 py-3 text-sm font-medium text-blue-700">
                        <Link
                          to={`/academic/years/${year.id}`}
                          className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                        >
                          {year.name}
                        </Link>
                        {year.id === currentYear?.id && <span className="academic-admin-current-badge">{t("years.currentLabel")}</span>}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">{formatAcademicDate(year.startDate)}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">{formatAcademicDate(year.endDate)}</td>
                      <td className="px-4 py-3"><AcademicStatusBadge status={year.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: resource-specific cards */}
            <div className="space-y-3 md:hidden">
              {filteredYears.map((year) => <YearCard key={year.id} year={year} isCurrent={year.id === currentYear?.id} />)}
            </div>
          </>
        )}
      </AcademicQueryState>
    </div>
  );
}
