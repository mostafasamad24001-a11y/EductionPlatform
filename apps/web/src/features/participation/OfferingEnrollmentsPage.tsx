import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type { OfferingEnrollmentResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useOfferingEnrollments } from "./use-offering-enrollments";
import { useSubjectOfferings } from "../academics/use-subject-offerings";
import { useSubjects } from "../academics/use-subjects";
import { useAcademicTerms } from "../academics/use-academic-terms";
import { useParticipationIdentityMap } from "./use-participation-identity-map";
import { AcademicPageHeader } from "../academics/AcademicPageHeader";
import { AcademicListToolbar } from "../academics/AcademicListToolbar";
import { AcademicEmptyState } from "../academics/AcademicEmptyState";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "../academics/AcademicErrorState";
import { ParticipationStatusBadge } from "./ParticipationStatusBadge";
import { composeOfferingLabel, composeCohortLabel } from "./participation-labels";
import { useAcademicCohorts } from "../academics/use-academic-cohorts";
import { useAcademicYears } from "../academics/use-academic-years";
import { useAcademicPrograms } from "../academics/use-academic-programs";
import { useAcademicLevels } from "../academics/use-academic-levels";

const DASH = "—";

function OfferingEnrollmentCard({
  enrollment,
  memberName,
  offeringLabel,
}: {
  enrollment: OfferingEnrollmentResponse;
  memberName: string;
  offeringLabel: string;
}): React.JSX.Element {
  const { t } = useTranslation("participation");
  return (
    <Link
      to={`/academic/participation/offerings/${enrollment.id}`}
      className="academic-admin-record focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-900">{memberName}</p>
        <ParticipationStatusBadge status={enrollment.status} />
      </div>
      <p className="mt-1 text-xs text-gray-500">{t("navigation.offeringPrefix", { label: offeringLabel })}</p>
    </Link>
  );
}

export function OfferingEnrollmentsPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const offeringFilter = searchParams.get("offeringId") ?? undefined;
  const statusFilter = searchParams.get("status") ?? undefined;

  const enrollmentsQuery = useOfferingEnrollments({
    subjectOfferingId: offeringFilter,
    status: statusFilter,
  });
  const offeringsQuery = useSubjectOfferings();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();

  const enrollments = enrollmentsQuery.data?.offeringEnrollments ?? [];

  const allMembershipIds = useMemo(
    () => enrollments.map((e) => e.institutionMembershipId),
    [enrollments],
  );
  const { identities } = useParticipationIdentityMap(allMembershipIds);

  const subjectMap = useMemo(
    () => new Map((subjectsQuery.data?.subjects ?? []).map((s) => [s.id, s.name])),
    [subjectsQuery.data],
  );
  const termMap = useMemo(
    () => new Map((termsQuery.data?.academicTerms ?? []).map((t) => [t.id, t.name])),
    [termsQuery.data],
  );
  const yearMap = useMemo(
    () => new Map((yearsQuery.data?.academicYears ?? []).map((y) => [y.id, y.name])),
    [yearsQuery.data],
  );
  const programMap = useMemo(
    () => new Map((programsQuery.data?.academicPrograms ?? []).map((p) => [p.id, p.name])),
    [programsQuery.data],
  );
  const levelMap = useMemo(
    () => new Map((levelsQuery.data?.academicLevels ?? []).map((l) => [l.id, l.name])),
    [levelsQuery.data],
  );
  const cohortLabelMap = useMemo(() => {
    const labels = new Map<string, string>();
    for (const c of cohortsQuery.data?.academicCohorts ?? []) {
      labels.set(c.id, composeCohortLabel(c, yearMap, programMap, levelMap));
    }
    return labels;
  }, [cohortsQuery.data, yearMap, programMap, levelMap]);

  const offeringLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const o of offeringsQuery.data?.subjectOfferings ?? []) {
      labels.set(o.id, composeOfferingLabel(o, subjectMap, termMap, cohortLabelMap));
    }
    return labels;
  }, [offeringsQuery.data, subjectMap, termMap, cohortLabelMap]);
  const filteredEnrollments = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return enrollments;
    return enrollments.filter((enrollment) => [
      identities.get(enrollment.institutionMembershipId)?.displayName ?? "",
      offeringLabels.get(enrollment.subjectOfferingId) ?? "",
    ].join(" ").toLocaleLowerCase().includes(query));
  }, [enrollments, identities, offeringLabels, search]);

  const queries = [enrollmentsQuery, offeringsQuery, subjectsQuery, termsQuery, cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("navigation.offeringEnrollments")}
        description={t("navigation.offeringEnrollmentsDescription")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.offeringEnrollments") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <Link to="/academic/participation/offerings/new" className="academic-admin-primary-button">{t("navigation.createEnrollment")}</Link>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicListToolbar
        label={t("navigation.searchOfferingEnrollments")}
        placeholder={t("navigation.searchOfferingEnrollmentsPlaceholder")}
        value={search}
        onChange={setSearch}
      >
        <label className="academic-admin-filter">
          <span>{t("fields.offering")}</span>
          <select
            value={offeringFilter ?? ""}
            onChange={(event) => setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              if (event.target.value) next.set("offeringId", event.target.value);
              else next.delete("offeringId");
              return next;
            }, { replace: true })}
          >
            <option value="">{t("navigation.allOfferings")}</option>
            {[...(offeringsQuery.data?.subjectOfferings ?? [])].map((offering) => (
              <option key={offering.id} value={offering.id}>{offeringLabels.get(offering.id) ?? t("navigation.unknownOffering")}</option>
            ))}
          </select>
        </label>
        <label className="academic-admin-filter">
          <span>{t("fields.status")}</span>
          <select
            value={statusFilter ?? ""}
            onChange={(event) => setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              if (event.target.value) next.set("status", event.target.value);
              else next.delete("status");
              return next;
            }, { replace: true })}
          >
            <option value="">{t("navigation.allStatuses")}</option>
            <option value="active">{t("status.active")}</option>
            <option value="completed">{t("status.completed")}</option>
            <option value="withdrawn">{t("status.withdrawn")}</option>
          </select>
        </label>
      </AcademicListToolbar>

      {isPending ? (
        <AcademicLoadingState label={t("navigation.loadingEnrollments")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
        />
      ) : filteredEnrollments.length === 0 ? (
        <AcademicEmptyState
          title={enrollments.length === 0 ? t("navigation.noEnrollments") : t("navigation.noSearchEnrollmentMatches")}
          description={enrollments.length === 0 ? t("navigation.offeringEmpty") : undefined}
        />
      ) : (
        <>
          {/* Desktop: semantic table */}
          <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
            <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
              <thead>
                <tr>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.student")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.offering")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredEnrollments.map((enrollment) => (
                  <tr key={enrollment.id}>
                    <td className="px-4 py-3 text-sm font-medium text-blue-700">
                      <Link
                        to={`/academic/participation/offerings/${enrollment.id}`}
                        className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {identities.get(enrollment.institutionMembershipId)?.displayName ?? DASH}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                        {offeringLabels.get(enrollment.subjectOfferingId) ?? DASH}
                        <span className="academic-admin-record-type">{t("navigation.offeringEnrollmentType")}</span>
                    </td>
                    <td className="px-4 py-3">
                      <ParticipationStatusBadge status={enrollment.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: cards */}
          <div className="space-y-3 md:hidden">
            {filteredEnrollments.map((enrollment) => (
              <OfferingEnrollmentCard
                key={enrollment.id}
                enrollment={enrollment}
                memberName={identities.get(enrollment.institutionMembershipId)?.displayName ?? DASH}
                offeringLabel={offeringLabels.get(enrollment.subjectOfferingId) ?? DASH}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
