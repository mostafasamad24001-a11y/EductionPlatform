import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router";
import { PermissionGuard } from "@/features/authorization";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { useTeachingAssignment, useDeleteTeachingAssignment } from "./use-teaching-assignments";
import { useSubjectOfferings } from "../academics/use-subject-offerings";
import { useSubjects } from "../academics/use-subjects";
import { useAcademicTerms } from "../academics/use-academic-terms";
import { useParticipationIdentityMap } from "./use-participation-identity-map";
import { AcademicPageHeader } from "../academics/AcademicPageHeader";
import { AcademicDeleteDialog } from "../academics/AcademicDeleteDialog";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "../academics/AcademicErrorState";
import { composeOfferingLabel, composeCohortLabel } from "./participation-labels";
import { mapParticipationError } from "./participation-error-map";
import { useAcademicCohorts } from "../academics/use-academic-cohorts";
import { useAcademicYears } from "../academics/use-academic-years";
import { useAcademicPrograms } from "../academics/use-academic-programs";
import { useAcademicLevels } from "../academics/use-academic-levels";

const DASH = "—";

export function TeachingAssignmentDetailPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const { formatDate } = useInstitutionDateFormatters();
  const navigate = useNavigate();
  const assignmentQuery = useTeachingAssignment(assignmentId);
  const offeringsQuery = useSubjectOfferings();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();
  const deleteMutation = useDeleteTeachingAssignment();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const membershipId = assignmentQuery.data?.institutionMembershipId;
  const { identities } = useParticipationIdentityMap(membershipId ? [membershipId] : []);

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

  const offeringLabel = useMemo(() => {
    const offering = (offeringsQuery.data?.subjectOfferings ?? []).find(
      (o) => o.id === assignmentQuery.data?.subjectOfferingId,
    );
    if (!offering) return DASH;
    return composeOfferingLabel(offering, subjectMap, termMap, cohortLabelMap);
  }, [offeringsQuery.data, assignmentQuery.data, subjectMap, termMap, cohortLabelMap]);

  const handleDelete = async () => {
    if (!assignmentId) return;
    await deleteMutation.mutateAsync(assignmentId, {
      onSuccess: () => void navigate("/academic/participation/assignments"),
    });
  };

  const queries = [assignmentQuery, offeringsQuery, subjectsQuery, termsQuery, cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  const assignment = assignmentQuery.data;
  const member = assignment ? identities.get(assignment.institutionMembershipId) : undefined;

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={member?.displayName ?? t("teachingAssignment.fallback")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.teachingAssignments"), to: "/academic/participation/assignments" },
          { label: member?.displayName ?? t("teachingAssignment.detail") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            {t("actions.delete")}
          </button>
        </PermissionGuard>
      </AcademicPageHeader>

      {isPending ? (
        <AcademicLoadingState label={t("teachingAssignment.loading")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
          notFoundTitle={t("teachingAssignment.notFound")}
        />
      ) : assignment ? (
        <section aria-label={t("teachingAssignment.information")} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.teacher")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{member?.displayName ?? DASH}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.offering")}</dt>
              <dd className="mt-1 text-sm text-gray-900">
                <Link className="academic-admin-inline-link" to={`/academic/offerings/${assignment.subjectOfferingId}`}>{offeringLabel}</Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.created")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{formatDate(assignment.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.updated")}</dt>
              <dd className="mt-1 text-sm text-gray-900">{formatDate(assignment.updatedAt)}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      <p className="mt-6 text-sm text-gray-500">
        <Link to="/academic/participation/assignments" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("teachingAssignment.back")}
        </Link>
      </p>

      <AcademicDeleteDialog
        open={deleteOpen}
        resourceName={member?.displayName ?? t("teachingAssignment.resourceFallback")}
        pending={deleteMutation.isPending}
        errorMessage={deleteMutation.error ? mapParticipationError(deleteMutation.error) : null}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
