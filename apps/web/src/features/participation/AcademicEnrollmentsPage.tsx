import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type { AcademicEnrollmentResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useAcademicEnrollments } from "./use-academic-enrollments";
import { useAcademicCohorts } from "../academics/use-academic-cohorts";
import { useParticipationIdentityMap } from "./use-participation-identity-map";
import { AcademicPageHeader } from "../academics/AcademicPageHeader";
import { AcademicListToolbar } from "../academics/AcademicListToolbar";
import { AcademicEmptyState } from "../academics/AcademicEmptyState";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "../academics/AcademicErrorState";
import { ParticipationStatusBadge } from "./ParticipationStatusBadge";
import { composeCohortLabel } from "./participation-labels";
import { useAcademicYears } from "../academics/use-academic-years";
import { useAcademicPrograms } from "../academics/use-academic-programs";
import { useAcademicLevels } from "../academics/use-academic-levels";

const DASH = "—";

function EnrollmentCard({
  enrollment,
  memberName,
  cohortLabel,
}: {
  enrollment: AcademicEnrollmentResponse;
  memberName: string;
  cohortLabel: string;
}): React.JSX.Element {
  const { t } = useTranslation("participation");
  return (
    <Link
      to={`/academic/participation/enrollments/${enrollment.id}`}
      className="academic-admin-record focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-900">{memberName}</p>
        <ParticipationStatusBadge status={enrollment.status} />
      </div>
      <p className="mt-1 text-xs text-gray-500">{t("navigation.cohortPrefix", { label: cohortLabel })}</p>
    </Link>
  );
}

export function AcademicEnrollmentsPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const cohortFilter = searchParams.get("cohortId") ?? undefined;
  const statusFilter = searchParams.get("status") ?? undefined;

  const enrollmentsQuery = useAcademicEnrollments({
    academicCohortId: cohortFilter,
    status: statusFilter,
  });
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();

  const enrollments = enrollmentsQuery.data?.academicEnrollments ?? [];

  const allMembershipIds = useMemo(
    () => enrollments.map((e) => e.institutionMembershipId),
    [enrollments],
  );
  const { identities } = useParticipationIdentityMap(allMembershipIds);

  const yearNames = useMemo(
    () => new Map((yearsQuery.data?.academicYears ?? []).map((y) => [y.id, y.name])),
    [yearsQuery.data],
  );
  const programNames = useMemo(
    () => new Map((programsQuery.data?.academicPrograms ?? []).map((p) => [p.id, p.name])),
    [programsQuery.data],
  );
  const levelNames = useMemo(
    () => new Map((levelsQuery.data?.academicLevels ?? []).map((l) => [l.id, l.name])),
    [levelsQuery.data],
  );


  const cohortLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const c of cohortsQuery.data?.academicCohorts ?? []) {
      labels.set(c.id, composeCohortLabel(c, yearNames, programNames, levelNames));
    }
    return labels;
  }, [cohortsQuery.data, yearNames, programNames, levelNames]);
  const filteredEnrollments = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return enrollments;
    return enrollments.filter((enrollment) => [
      identities.get(enrollment.institutionMembershipId)?.displayName ?? "",
      cohortLabels.get(enrollment.academicCohortId) ?? "",
    ].join(" ").toLocaleLowerCase().includes(query));
  }, [enrollments, identities, cohortLabels, search]);

  const queries = [enrollmentsQuery, cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("navigation.academicEnrollments")}
        description={t("navigation.academicEnrollmentsDescription")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.academicEnrollments") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <Link to="/academic/participation/enrollments/new" className="academic-admin-primary-button">{t("navigation.createEnrollment")}</Link>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicListToolbar
        label={t("navigation.searchAcademicEnrollments")}
        placeholder={t("navigation.searchAcademicEnrollmentsPlaceholder")}
        value={search}
        onChange={setSearch}
      >
        <label className="academic-admin-filter">
          <span>{t("fields.cohort")}</span>
          <select
            value={cohortFilter ?? ""}
            onChange={(event) => setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              if (event.target.value) next.set("cohortId", event.target.value);
              else next.delete("cohortId");
              return next;
            }, { replace: true })}
          >
            <option value="">{t("navigation.allCohorts")}</option>
            {(cohortsQuery.data?.academicCohorts ?? []).map((cohort) => (
              <option key={cohort.id} value={cohort.id}>{cohortLabels.get(cohort.id) ?? cohort.name}</option>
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
          description={enrollments.length === 0 ? t("navigation.academicEmpty") : undefined}
        />
      ) : (
        <>
          {/* Desktop: semantic table */}
          <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
            <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
              <thead>
                <tr>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.student")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.cohort")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredEnrollments.map((enrollment) => (
                  <tr key={enrollment.id}>
                    <td className="px-4 py-3 text-sm font-medium text-blue-700">
                      <Link
                        to={`/academic/participation/enrollments/${enrollment.id}`}
                        className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {identities.get(enrollment.institutionMembershipId)?.displayName ?? DASH}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                      {cohortLabels.get(enrollment.academicCohortId) ?? DASH}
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
              <EnrollmentCard
                key={enrollment.id}
                enrollment={enrollment}
                memberName={identities.get(enrollment.institutionMembershipId)?.displayName ?? DASH}
                cohortLabel={cohortLabels.get(enrollment.academicCohortId) ?? DASH}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
