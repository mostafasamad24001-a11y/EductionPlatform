import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type { TeachingAssignmentResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useTeachingAssignments } from "./use-teaching-assignments";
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
import { composeOfferingLabel, composeCohortLabel } from "./participation-labels";
import { useAcademicCohorts } from "../academics/use-academic-cohorts";
import { useAcademicYears } from "../academics/use-academic-years";
import { useAcademicPrograms } from "../academics/use-academic-programs";
import { useAcademicLevels } from "../academics/use-academic-levels";

const DASH = "—";

function TeachingAssignmentCard({
  assignment,
  memberName,
  avatarUrl,
  offeringLabel,
}: {
  assignment: TeachingAssignmentResponse;
  memberName: string;
  avatarUrl: string | null;
  offeringLabel: string;
}): React.JSX.Element {
  const { t } = useTranslation("participation");
  return (
    <Link
      to={`/academic/participation/assignments/${assignment.id}`}
      className="academic-admin-record focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <TeacherIdentity name={memberName} avatarUrl={avatarUrl} />
      <span className="academic-admin-record-copy">
        <span className="academic-admin-record-title">{memberName}</span>
        <span className="academic-admin-record-meta">{t("navigation.offeringPrefix", { label: offeringLabel })}</span>
      </span>
      <span className="academic-admin-record-mark" aria-hidden="true">✓</span>
    </Link>
  );
}

function TeacherIdentity({ name, avatarUrl }: { name: string; avatarUrl: string | null }): React.JSX.Element {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => [...part][0]).filter(Boolean).join("");
  return avatarUrl
    ? <img className="academic-admin-avatar" src={avatarUrl} alt="" />
    : <span className="academic-admin-avatar academic-admin-avatar-fallback" aria-hidden="true">{initials || "?"}</span>;
}

export function TeachingAssignmentsPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const offeringFilter = searchParams.get("offeringId") ?? undefined;

  const assignmentsQuery = useTeachingAssignments({
    subjectOfferingId: offeringFilter,
  });
  const offeringsQuery = useSubjectOfferings();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();

  const assignments = assignmentsQuery.data?.teachingAssignments ?? [];

  const allMembershipIds = useMemo(
    () => assignments.map((a) => a.institutionMembershipId),
    [assignments],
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
  const filteredAssignments = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return assignments;
    return assignments.filter((assignment) => [
      identities.get(assignment.institutionMembershipId)?.displayName ?? "",
      offeringLabels.get(assignment.subjectOfferingId) ?? "",
    ].join(" ").toLocaleLowerCase().includes(query));
  }, [assignments, identities, offeringLabels, search]);

  const queries = [assignmentsQuery, offeringsQuery, subjectsQuery, termsQuery, cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("navigation.teachingAssignments")}
        description={t("navigation.teachingAssignmentsDescription")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.teachingAssignments") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <Link to="/academic/participation/assignments/new" className="academic-admin-primary-button">{t("actions.createAssignment")}</Link>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicListToolbar
        label={t("navigation.searchTeachingAssignments")}
        placeholder={t("navigation.searchTeachingAssignmentsPlaceholder")}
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
              <option key={offering.id} value={offering.id}>{offeringLabels.get(offering.id) ?? DASH}</option>
            ))}
          </select>
        </label>
      </AcademicListToolbar>

      {isPending ? (
        <AcademicLoadingState label={t("navigation.loadingTeachingAssignments")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
        />
      ) : filteredAssignments.length === 0 ? (
        <AcademicEmptyState
          title={assignments.length === 0 ? t("navigation.noTeachingAssignments") : t("navigation.noTeachingAssignmentMatches")}
          description={assignments.length === 0 ? t("navigation.teachingAssignmentsEmpty") : undefined}
        />
      ) : (
        <>
          {/* Desktop: semantic table */}
          <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
            <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
              <thead>
                <tr>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.teacher")}</th>
                  <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.offering")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredAssignments.map((assignment) => (
                  <tr key={assignment.id}>
                    <td className="px-4 py-3 text-sm font-medium text-blue-700">
                      <Link
                        to={`/academic/participation/assignments/${assignment.id}`}
                        className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        <span className="academic-admin-teacher-cell">
                          <TeacherIdentity
                            name={identities.get(assignment.institutionMembershipId)?.displayName ?? DASH}
                            avatarUrl={identities.get(assignment.institutionMembershipId)?.avatarUrl ?? null}
                          />
                          <span>{identities.get(assignment.institutionMembershipId)?.displayName ?? DASH}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                      {offeringLabels.get(assignment.subjectOfferingId) ?? DASH}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: cards */}
          <div className="space-y-3 md:hidden">
            {filteredAssignments.map((assignment) => (
              <TeachingAssignmentCard
                key={assignment.id}
                assignment={assignment}
                memberName={identities.get(assignment.institutionMembershipId)?.displayName ?? DASH}
                avatarUrl={identities.get(assignment.institutionMembershipId)?.avatarUrl ?? null}
                offeringLabel={offeringLabels.get(assignment.subjectOfferingId) ?? DASH}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
