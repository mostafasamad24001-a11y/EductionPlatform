import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type { SubjectOfferingResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useSubjectOfferings } from "./use-subject-offerings";
import { useSubjects } from "./use-subjects";
import { useAcademicTerms } from "./use-academic-terms";
import { useAcademicCohorts } from "./use-academic-cohorts";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicListToolbar } from "./AcademicListToolbar";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "./AcademicErrorState";

const DASH = "—";

function OfferingCard({
  offering,
  subjectName,
  termName,
  cohortName,
}: {
  offering: SubjectOfferingResponse;
  subjectName: string;
  termName: string;
  cohortName: string;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <Link
      to={`/academic/offerings/${offering.id}`}
      className="academic-admin-record focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <span className="academic-admin-record-mark" aria-hidden="true">▣</span>
      <span className="academic-admin-record-copy">
        <span className="academic-admin-record-title">{subjectName}</span>
        <span className="academic-admin-record-meta">{t("offerings.cardContext", { term: termName, cohort: cohortName })}</span>
        <span className="academic-admin-record-type">{t("offerings.contextualOffering")}</span>
      </span>
      <AcademicStatusBadge status={offering.status} />
    </Link>
  );
}

function nameMap(
  items: readonly { id: string; name: string }[] | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items ?? []) map.set(item.id, item.name);
  return map;
}

/**
 * SubjectOfferingsPage — read-only list (backend order: created_at DESC).
 * Bounded composition: exactly 4 bulk requests cold (offerings + subjects +
 * terms + cohorts); foreign-key labels resolve via Maps — no per-row
 * requests. ?termId= and ?cohortId= are CLIENT-SIDE display filters only.
 */
export function SubjectOfferingsPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const offeringsQuery = useSubjectOfferings();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();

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

  const termFilter = searchParams.get("termId");
  const cohortFilter = searchParams.get("cohortId");
  const subjectFilter = searchParams.get("subjectId");

  const allOfferings = offeringsQuery.data?.subjectOfferings ?? [];
  const offerings = useMemo(
    () =>
      allOfferings.filter(
        (o) =>
          (!termFilter || o.academicTermId === termFilter) &&
          (!cohortFilter || o.academicCohortId === cohortFilter) &&
          (!subjectFilter || o.subjectId === subjectFilter),
      ),
    [allOfferings, termFilter, cohortFilter, subjectFilter],
  );
  const filteredOfferings = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return offerings;
    return offerings.filter((offering) => [
      resolveLabel(subjectNames, offering.subjectId),
      resolveLabel(termNames, offering.academicTermId),
      resolveLabel(cohortNames, offering.academicCohortId),
    ].join(" ").toLocaleLowerCase().includes(query));
  }, [offerings, search, subjectNames, termNames, cohortNames]);

  const updateFilter = (key: "termId" | "cohortId" | "subjectId", value: string) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  };

  const queries = [offeringsQuery, subjectsQuery, termsQuery, cohortsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  const resolveLabel = (
    map: Map<string, string>,
    id: string,
  ): string => map.get(id) ?? DASH;

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("offerings.title")}
        description={t("offerings.description")}
        breadcrumbs={[{ label: t("navigation.academic"), to: "/academic" }, { label: t("offerings.title") }]}
      >
        <PermissionGuard permission="academics.manage">
          <Link to="/academic/offerings/new" className="academic-admin-primary-button">{t("offerings.create")}</Link>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicListToolbar
        label={t("offerings.search")}
        placeholder={t("offerings.searchPlaceholder")}
        value={search}
        onChange={setSearch}
      >
        <label className="academic-admin-filter">
          <span>{t("fields.subject")}</span>
          <select value={subjectFilter ?? ""} onChange={(event) => updateFilter("subjectId", event.target.value)}>
            <option value="">{t("offerings.filterSubject")}</option>
            {(subjectsQuery.data?.subjects ?? []).map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="academic-admin-filter">
          <span>{t("fields.term")}</span>
          <select value={termFilter ?? ""} onChange={(event) => updateFilter("termId", event.target.value)}>
            <option value="">{t("offerings.filterTerm")}</option>
            {(termsQuery.data?.academicTerms ?? []).map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
          </select>
        </label>
        <label className="academic-admin-filter">
          <span>{t("fields.cohort")}</span>
          <select value={cohortFilter ?? ""} onChange={(event) => updateFilter("cohortId", event.target.value)}>
            <option value="">{t("offerings.filterCohort")}</option>
            {(cohortsQuery.data?.academicCohorts ?? []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
          </select>
        </label>
      </AcademicListToolbar>

      {isPending ? (
        <AcademicLoadingState label={t("offerings.loading")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
        />
      ) : filteredOfferings.length === 0 ? (
        <AcademicEmptyState
          title={offerings.length === 0 ? t("offerings.emptyTitle") : t("offerings.noSearchResults")}
          description={
            (termFilter || cohortFilter || subjectFilter) && offerings.length === 0
              ? t("offerings.emptyFiltered")
              : offerings.length === 0
                ? t("offerings.emptyDescription")
                : undefined
          }
        />
      ) : (
        <>
          {/* Desktop: semantic table */}
            <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
            <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
                <thead>
                <tr>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.subject")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.term")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.cohort")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredOfferings.map((offering) => (
                  <tr key={offering.id}>
                    <td className="px-4 py-3 text-sm font-medium text-blue-700">
                      <Link
                        to={`/academic/offerings/${offering.id}`}
                        className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {resolveLabel(subjectNames, offering.subjectId)}
                      </Link>
                      <span className="academic-admin-record-type">{t("offerings.contextualOffering")}</span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">{resolveLabel(termNames, offering.academicTermId)}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{resolveLabel(cohortNames, offering.academicCohortId)}</td>
                    <td className="px-4 py-3"><AcademicStatusBadge status={offering.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: cards */}
          <div className="space-y-3 md:hidden">
            {filteredOfferings.map((offering) => (
              <OfferingCard
                key={offering.id}
                offering={offering}
                subjectName={resolveLabel(subjectNames, offering.subjectId)}
                termName={resolveLabel(termNames, offering.academicTermId)}
                cohortName={resolveLabel(cohortNames, offering.academicCohortId)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
