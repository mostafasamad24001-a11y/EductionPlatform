import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type {
  AcademicCohortResponse,
} from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useAcademicCohorts } from "./use-academic-cohorts";
import { useAcademicYears } from "./use-academic-years";
import { useAcademicPrograms } from "./use-academic-programs";
import { useAcademicLevels } from "./use-academic-levels";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicListToolbar } from "./AcademicListToolbar";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "./AcademicErrorState";
import { formatNumber } from "../localization/formatters";

const DASH = "—";

function CohortCard({
  cohort,
  yearName,
  programName,
  levelName,
}: {
  cohort: AcademicCohortResponse;
  yearName: string;
  programName: string;
  levelName: string;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <article className="academic-admin-record academic-admin-cohort-record">
      <Link to={`/academic/cohorts/${cohort.id}`} className="academic-admin-cohort-main">
        <span className="academic-admin-record-mark" aria-hidden="true">◉</span>
        <span className="academic-admin-record-copy">
          <span className="academic-admin-record-title">{cohort.name}</span>
          <span className="academic-admin-record-meta">{yearName} · {programName} · {levelName}</span>
          {cohort.capacity !== null && <span className="academic-admin-record-meta">{t("cohorts.capacity", { number: formatNumber(cohort.capacity) })}</span>}
        </span>
        <AcademicStatusBadge status={cohort.status} />
      </Link>
      <PermissionGuard permission="academics.manage">
        <Link className="academic-admin-inline-link" to={`/academic/participation/enrollments?cohortId=${encodeURIComponent(cohort.id)}`}>
          {t("cohorts.manageEnrollments")}
        </Link>
      </PermissionGuard>
    </article>
  );
}

function nameMap(
  items: readonly { id: string; name: string }[] | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items ?? []) map.set(item.id, item.name);
  return map;
}

function resolveLabel(
  map: Map<string, string>,
  id: string | null | undefined,
): string {
  return id ? (map.get(id) ?? DASH) : DASH;
}

/**
 * AcademicCohortsPage — read-only list (backend order: name ASC).
 * Bounded composition: exactly 4 bulk requests cold (cohorts + years +
 * programs + levels); foreign-key labels resolve via Maps — no per-row
 * detail requests. Optional ?yearId= filter is CLIENT-SIDE display
 * filtering only — it never changes API requests.
 */
export function AcademicCohortsPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const [search, setSearch] = useState("");
  const [programFilter, setProgramFilter] = useState("");
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();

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

  const [searchParams, setSearchParams] = useSearchParams();
  const yearFilter = searchParams.get("yearId");

  const allCohorts = cohortsQuery.data?.academicCohorts ?? [];
  const cohorts = useMemo(
    () =>
      yearFilter
        ? allCohorts.filter((c) => c.academicYearId === yearFilter)
        : allCohorts,
    [allCohorts, yearFilter],
  );
  const filteredCohorts = useMemo(() => cohorts.filter((cohort) => {
    const matchesProgram = !programFilter || cohort.academicProgramId === programFilter;
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query || [
      cohort.name,
      resolveLabel(yearNames, cohort.academicYearId),
      resolveLabel(programNames, cohort.academicProgramId),
      resolveLabel(levelNames, cohort.academicLevelId),
    ].join(" ").toLocaleLowerCase().includes(query);
    return matchesProgram && matchesSearch;
  }), [cohorts, programFilter, search, yearNames, programNames, levelNames]);

  const queries = [cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("cohorts.title")}
        description={t("cohorts.description")}
        breadcrumbs={[{ label: t("navigation.academic"), to: "/academic" }, { label: t("cohorts.title") }]}
      >
        <PermissionGuard permission="academics.manage">
          <div className="academic-admin-header-actions">
            <Link to="/academic/participation/enrollments" className="academic-admin-secondary-button">{t("cohorts.manageEnrollments")}</Link>
            <Link to="/academic/cohorts/new" className="academic-admin-primary-button">{t("cohorts.create")}</Link>
          </div>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicListToolbar
        label={t("cohorts.search")}
        placeholder={t("cohorts.searchPlaceholder")}
        value={search}
        onChange={setSearch}
      >
        <label className="academic-admin-filter">
          <span>{t("fields.year")}</span>
          <select
            value={yearFilter ?? ""}
            onChange={(event) => setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              if (event.target.value) next.set("yearId", event.target.value);
              else next.delete("yearId");
              return next;
            }, { replace: true })}
          >
            <option value="">{t("cohorts.filterYear")}</option>
            {(yearsQuery.data?.academicYears ?? []).map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
          </select>
        </label>
        <label className="academic-admin-filter">
          <span>{t("fields.program")}</span>
          <select value={programFilter} onChange={(event) => setProgramFilter(event.target.value)}>
            <option value="">{t("cohorts.filterProgram")}</option>
            {(programsQuery.data?.academicPrograms ?? []).map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}
          </select>
        </label>
      </AcademicListToolbar>

      {isPending ? (
        <AcademicLoadingState label={t("cohorts.loading")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
        />
      ) : filteredCohorts.length === 0 ? (
        <AcademicEmptyState
          title={cohorts.length === 0 ? t("cohorts.emptyTitle") : t("cohorts.noSearchResults")}
          description={cohorts.length > 0
            ? undefined
            : yearFilter
              ? t("cohorts.emptyFiltered")
              : t("cohorts.emptyDescription")
          }
        />
      ) : (
        <>
          {/* Desktop: semantic table */}
          <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
            <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
              <thead>
                <tr>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.year")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.program")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.level")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.capacity")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                  <PermissionGuard permission="academics.manage"><th scope="col">{t("fields.actions")}</th></PermissionGuard>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredCohorts.map((cohort) => (
                  <tr key={cohort.id}>
                    <td className="px-4 py-3 text-sm font-medium text-blue-700">
                      <Link
                        to={`/academic/cohorts/${cohort.id}`}
                        className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {cohort.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">{resolveLabel(yearNames, cohort.academicYearId)}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{resolveLabel(programNames, cohort.academicProgramId)}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{resolveLabel(levelNames, cohort.academicLevelId)}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{cohort.capacity === null ? DASH : formatNumber(cohort.capacity)}</td>
                    <td className="px-4 py-3"><AcademicStatusBadge status={cohort.status} /></td>
                    <PermissionGuard permission="academics.manage">
                      <td><Link className="academic-admin-inline-link" to={`/academic/participation/enrollments?cohortId=${encodeURIComponent(cohort.id)}`}>{t("cohorts.manageEnrollments")}</Link></td>
                    </PermissionGuard>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: cards */}
          <div className="space-y-3 md:hidden">
            {filteredCohorts.map((cohort) => (
              <CohortCard
                key={cohort.id}
                cohort={cohort}
                yearName={resolveLabel(yearNames, cohort.academicYearId)}
                programName={resolveLabel(programNames, cohort.academicProgramId)}
                levelName={resolveLabel(levelNames, cohort.academicLevelId)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
