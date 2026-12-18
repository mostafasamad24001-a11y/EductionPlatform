import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router";
import { useMemo } from "react";
import { PermissionGuard } from "@/features/authorization";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { useAcademicEnrollment, useDeleteAcademicEnrollment, useUpdateAcademicEnrollment } from "./use-academic-enrollments";
import { useAcademicCohorts } from "../academics/use-academic-cohorts";
import { useParticipationIdentityMap } from "./use-participation-identity-map";
import { useAcademicYears } from "../academics/use-academic-years";
import { useAcademicPrograms } from "../academics/use-academic-programs";
import { useAcademicLevels } from "../academics/use-academic-levels";
import { AcademicPageHeader } from "../academics/AcademicPageHeader";
import { AcademicDeleteDialog } from "../academics/AcademicDeleteDialog";
import {
  AcademicErrorState,
  AcademicLoadingState,
} from "../academics/AcademicErrorState";
import { ParticipationStatusBadge } from "./ParticipationStatusBadge";
import { composeCohortLabel } from "./participation-labels";
import { mapParticipationError } from "./participation-error-map";


const DASH = "—";

export function AcademicEnrollmentDetailPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const { enrollmentId } = useParams<{ enrollmentId: string }>();
  const { formatDate } = useInstitutionDateFormatters();
  const navigate = useNavigate();
  const enrollmentQuery = useAcademicEnrollment(enrollmentId);
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();
  const deleteMutation = useDeleteAcademicEnrollment();
  const updateMutation = useUpdateAcademicEnrollment();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [statusDraft, setStatusDraft] = useState<string | null>(null);

  const membershipId = enrollmentQuery.data?.institutionMembershipId;
  const { identities } = useParticipationIdentityMap(membershipId ? [membershipId] : []);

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

  const cohortLabel = useMemo(() => {
    const cohort = (cohortsQuery.data?.academicCohorts ?? []).find(
      (c) => c.id === enrollmentQuery.data?.academicCohortId,
    );
    if (!cohort) return DASH;
    return composeCohortLabel(cohort, yearNames, programNames, levelNames);
  }, [cohortsQuery.data, enrollmentQuery.data, yearNames, programNames, levelNames]);

  const handleDelete = async () => {
    if (!enrollmentId) return;
    await deleteMutation.mutateAsync(enrollmentId, {
      onSuccess: () => void navigate("/academic/participation/enrollments"),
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

  const queries = [enrollmentQuery, cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);
  const firstError = queries.find((q) => q.isError);

  const enrollment = enrollmentQuery.data;
  const member = enrollment ? identities.get(enrollment.institutionMembershipId) : undefined;
  const currentStatus = statusDraft ?? enrollment?.status ?? "active";

  return (
    <div>
      <AcademicPageHeader
        title={member?.displayName ?? t("enrollment.academicFallback")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.academicEnrollments"), to: "/academic/participation/enrollments" },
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
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.cohort")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{cohortLabel}</dd>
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
        <Link to="/academic/participation/enrollments" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("navigation.backAcademic")}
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
