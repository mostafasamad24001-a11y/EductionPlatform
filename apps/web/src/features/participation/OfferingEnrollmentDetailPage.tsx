import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router";
import { PermissionGuard } from "@/features/authorization";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { useOfferingEnrollment, useDeleteOfferingEnrollment, useUpdateOfferingEnrollment } from "./use-offering-enrollments";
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
import { ParticipationStatusBadge } from "./ParticipationStatusBadge";
import { composeOfferingLabel, composeCohortLabel } from "./participation-labels";
import { mapParticipationError } from "./participation-error-map";
import { useAcademicCohorts } from "../academics/use-academic-cohorts";
import { useAcademicYears } from "../academics/use-academic-years";
import { useAcademicPrograms } from "../academics/use-academic-programs";
import { useAcademicLevels } from "../academics/use-academic-levels";

const DASH = "—";

export function OfferingEnrollmentDetailPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const { enrollmentId } = useParams<{ enrollmentId: string }>();
  const { formatDate } = useInstitutionDateFormatters();
  const navigate = useNavigate();
  const enrollmentQuery = useOfferingEnrollment(enrollmentId);
  const offeringsQuery = useSubjectOfferings();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();
  const deleteMutation = useDeleteOfferingEnrollment();
  const updateMutation = useUpdateOfferingEnrollment();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [statusDraft, setStatusDraft] = useState<string | null>(null);

  const membershipId = enrollmentQuery.data?.institutionMembershipId;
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
      (o) => o.id === enrollmentQuery.data?.subjectOfferingId,
    );
    if (!offering) return DASH;
    return composeOfferingLabel(offering, subjectMap, termMap, cohortLabelMap);
  }, [offeringsQuery.data, enrollmentQuery.data, subjectMap, termMap, cohortLabelMap]);

  const handleDelete = async () => {
    if (!enrollmentId) return;
    await deleteMutation.mutateAsync(enrollmentId, {
      onSuccess: () => void navigate("/academic/participation/offerings"),
    });
  };

  const handleStatusSave = async () => {
    if (!enrollmentId || !statusDraft) return;
    await updateMutation.mutateAsync({
      id: enrollmentId,
      input: { status: statusDraft as "active" | "completed" | "withdrawn" },
    });
    setStatusDraft(null);
  };

  const queries = [enrollmentQuery, offeringsQuery, subjectsQuery, termsQuery, cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  const enrollment = enrollmentQuery.data;
  const member = enrollment ? identities.get(enrollment.institutionMembershipId) : undefined;
  const currentStatus = statusDraft ?? enrollment?.status ?? "active";

  return (
    <div>
      <AcademicPageHeader
        title={member?.displayName ?? t("enrollment.offeringFallback")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.offeringEnrollments"), to: "/academic/participation/offerings" },
          { label: member?.displayName ?? t("navigation.detail") },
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
        <AcademicLoadingState label={t("enrollment.loading")} />
      ) : firstError ? (
        <AcademicErrorState
          error={firstError.error}
          onRetry={() => void firstError.refetch()}
          notFoundTitle={t("enrollment.notFound")}
        />
      ) : enrollment ? (
        <>
          <section aria-label={t("enrollment.information")} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.student")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{member?.displayName ?? DASH}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.offering")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{offeringLabel}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</dt>
                <dd className="mt-1"><ParticipationStatusBadge status={enrollment.status} /></dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.created")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{formatDate(enrollment.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.updated")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{formatDate(enrollment.updatedAt)}</dd>
              </div>
            </dl>
          </section>

          <PermissionGuard permission="academics.manage">
            <section aria-label={t("enrollment.updateStatus")} className="mt-6 rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-gray-900">{t("enrollment.updateStatusHeading")}</h2>
              <div className="mt-3 flex items-end gap-3">
                <div className="flex-1">
                  <label htmlFor="status-select" className="block text-xs font-medium text-gray-700">{t("fields.status")}</label>
                  <select
                    id="status-select"
                    value={currentStatus}
                    onChange={(e) => setStatusDraft(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="active">{t("status.active")}</option>
                    <option value="completed">{t("status.completed")}</option>
                    <option value="withdrawn">{t("status.withdrawn")}</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => void handleStatusSave()}
                  disabled={!statusDraft || statusDraft === enrollment.status || updateMutation.isPending}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
                >
                  {updateMutation.isPending ? t("actions.saving") : t("actions.save")}
                </button>
              </div>
              {updateMutation.isError && (
                <p role="alert" className="mt-2 text-sm text-red-600">
                  {mapParticipationError(updateMutation.error)}
                </p>
              )}
            </section>
          </PermissionGuard>
        </>
      ) : null}

      <p className="mt-6 text-sm text-gray-500">
        <Link to="/academic/participation/offerings" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("navigation.backOffering")}
        </Link>
      </p>

      <AcademicDeleteDialog
        open={deleteOpen}
        resourceName={member?.displayName ?? t("enrollment.resourceFallback")}
        pending={deleteMutation.isPending}
        errorMessage={deleteMutation.error ? mapParticipationError(deleteMutation.error) : null}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
