import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router";
import type { AcademicLevelResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useAcademicProgram, useDeleteAcademicProgram } from "./use-academic-programs";
import { useAcademicLevelsByProgram, useDeleteAcademicLevel } from "./use-academic-levels";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";
import { mapAcademicError } from "./academic-error-map";
import { formatNumber } from "../localization/formatters";

const DASH = "—";

function LevelCard({
  level,
  programId,
  onDeleteClick,
}: {
  level: AcademicLevelResponse;
  programId: string;
  onDeleteClick: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-900">{level.name}</p>
        <AcademicStatusBadge status={level.status} />
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {t("fields.sequence", { number: formatNumber(level.sequence) })}
      </p>
      {level.description && (
        <p className="mt-1 text-xs text-gray-500">{level.description}</p>
      )}
      <PermissionGuard permission="academics.manage">
        <div className="mt-3 flex gap-2">
          <Link
            to={`/academic/programs/${programId}/levels/${level.id}/edit`}
            className="inline-flex items-center rounded-md border border-gray-300 bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {t("actions.edit")}
          </Link>
          <button
            type="button"
            onClick={onDeleteClick}
            className="inline-flex items-center rounded-md border border-red-300 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            {t("actions.delete")}
          </button>
        </div>
      </PermissionGuard>
    </div>
  );
}

/**
 * AcademicProgramDetailPage — program info + its levels (sequence ASC).
 * Cold architecture: exactly 2 requests (program detail + filtered levels).
 * Levels have NO separate route — they render inside program detail.
 */
export function AcademicProgramDetailPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { programId } = useParams<{ programId: string }>();
  const navigate = useNavigate();
  const programQuery = useAcademicProgram(programId);
  const levelsQuery = useAcademicLevelsByProgram(programId);
  const levels = levelsQuery.data?.academicLevels;
  const deleteMutation = useDeleteAcademicProgram();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const levelDeleteMutation = useDeleteAcademicLevel();
  const [levelDeleteOpen, setLevelDeleteOpen] = useState(false);
  const [levelToDelete, setLevelToDelete] = useState<AcademicLevelResponse | null>(null);

  const handleDelete = async () => {
    if (!programId) return;
    await deleteMutation.mutateAsync(programId, {
      onSuccess: () => {
        void navigate("/academic/programs");
      },
    });
  };

  const handleLevelDelete = async () => {
    if (!levelToDelete || !programId) return;
    await levelDeleteMutation.mutateAsync(
      { id: levelToDelete.id, academicProgramId: programId },
      {
        onSuccess: () => {
          setLevelDeleteOpen(false);
          setLevelToDelete(null);
        },
      },
    );
  };

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={programQuery.data?.name ?? t("program.title")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("navigation.programs"), to: "/academic/programs" },
          { label: programQuery.data?.name ?? t("program.detail") },
        ]}
      >
        <PermissionGuard permission="academics.manage">
          <div className="flex gap-2">
            <Link
              to={`/academic/programs/${programId}/edit`}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t("actions.edit")}
            </Link>
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="inline-flex items-center rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              {t("actions.delete")}
            </button>
          </div>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicQueryState
        query={programQuery}
        loadingLabel={t("program.loading")}
        notFoundTitle={t("program.notFound")}
      >
        {programQuery.data && (
          <section aria-label={t("fields.programInformation")} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.code")}</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {programQuery.data.code ?? DASH}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</dt>
                <dd className="mt-1 text-sm text-gray-900">{programQuery.data.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.description")}</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {programQuery.data.description ?? DASH}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</dt>
                <dd className="mt-1"><AcademicStatusBadge status={programQuery.data.status} /></dd>
              </div>
            </dl>
          </section>
        )}
      </AcademicQueryState>

      <section aria-label={t("fields.levels")} className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">{t("fields.levels")}</h2>
          <PermissionGuard permission="academics.manage">
            <Link
              to={`/academic/programs/${programId}/levels/new`}
              className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t("program.addLevel")}
            </Link>
          </PermissionGuard>
        </div>
        <AcademicQueryState
          query={levelsQuery}
          loadingLabel={t("program.loadingLevels")}
        >
          {levels && levels.length === 0 ? (
            <AcademicEmptyState
              title={t("program.noLevels")}
              description={t("program.levelsDescription")}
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
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.description")}</th>
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                      <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.actions")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {levels?.map((level) => (
                      <tr key={level.id}>
                        <td className="px-4 py-3 text-sm text-gray-700">{formatNumber(level.sequence)}</td>
                        <td className="px-4 py-3 text-sm font-medium text-gray-900">{level.name}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{level.description ?? DASH}</td>
                        <td className="px-4 py-3"><AcademicStatusBadge status={level.status} /></td>
                        <td className="px-4 py-3">
                          <PermissionGuard permission="academics.manage">
                            <div className="flex gap-2">
                              <Link
                                to={`/academic/programs/${programId}/levels/${level.id}/edit`}
                                className="inline-flex items-center rounded-md border border-gray-300 bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                              >
                                {t("actions.edit")}
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  setLevelToDelete(level);
                                  setLevelDeleteOpen(true);
                                }}
                                className="inline-flex items-center rounded-md border border-red-300 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                              >
                                {t("actions.delete")}
                              </button>
                            </div>
                          </PermissionGuard>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: cards */}
              <div className="space-y-3 md:hidden">
                {levels?.map((level) => (
                  <LevelCard
                    key={level.id}
                    level={level}
                    programId={programId!}
                    onDeleteClick={() => {
                      setLevelToDelete(level);
                      setLevelDeleteOpen(true);
                    }}
                  />
                ))}
              </div>
            </>
          )}
        </AcademicQueryState>
      </section>

      <p className="mt-6 text-sm text-gray-500">
        <Link to="/academic/programs" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          {t("actions.backToPrograms")}
        </Link>
      </p>

      <AcademicDeleteDialog
        open={deleteOpen}
        resourceName={programQuery.data?.name ?? t("program.resourceFallback")}
        pending={deleteMutation.isPending}
        errorMessage={deleteMutation.error ? mapAcademicError(deleteMutation.error) : null}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />

      <AcademicDeleteDialog
        open={levelDeleteOpen}
        resourceName={levelToDelete?.name ?? t("program.levelFallback")}
        pending={levelDeleteMutation.isPending}
        errorMessage={levelDeleteMutation.error ? mapAcademicError(levelDeleteMutation.error) : null}
        onConfirm={() => void handleLevelDelete()}
        onCancel={() => {
          setLevelDeleteOpen(false);
          setLevelToDelete(null);
        }}
      />
    </div>
  );
}
