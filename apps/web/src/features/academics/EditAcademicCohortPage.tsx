import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicCohort, useUpdateAcademicCohort } from "./use-academic-cohorts";
import { useAcademicYears } from "./use-academic-years";
import { useAcademicPrograms } from "./use-academic-programs";
import { useAcademicLevels } from "./use-academic-levels";
import { useAcademicCohorts } from "./use-academic-cohorts";
import { useAcademicWriteGate } from "./academic-gate";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicCohortForm } from "./AcademicCohortForm";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicLoadingState } from "./AcademicErrorState";

export function EditAcademicCohortPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { cohortId } = useParams<{ cohortId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const cohortQuery = useAcademicCohort(cohortId);
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();
  const cohortsQuery = useAcademicCohorts();
  const updateMutation = useUpdateAcademicCohort();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await updateMutation.mutateAsync({
      id: cohortId!,
      input: data as Parameters<typeof updateMutation.mutateAsync>[0]["input"],
    });
    navigate(`/academic/cohorts/${cohortId}`);
  };

  return (
    <AcademicFormLayout
      title={t("cohorts.editTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("cohorts.title"), to: "/academic/cohorts" },
        { label: cohortQuery.data?.name ?? t("cohorts.resourceFallback"), to: `/academic/cohorts/${cohortId}` },
        { label: t("actions.edit") },
      ]}
    >
      <AcademicQueryState query={cohortQuery} loadingLabel={t("cohorts.loadingDetail")}>
        {cohortQuery.data && yearsQuery.data && programsQuery.data && levelsQuery.data && cohortsQuery.data && (
          <div key={`${gate.institutionId}:${cohortId}`}>
            <AcademicCohortForm
              mode="edit"
              years={yearsQuery.data.academicYears}
              programs={programsQuery.data.academicPrograms}
              levels={levelsQuery.data.academicLevels}
              cohorts={cohortsQuery.data.academicCohorts}
              initialValues={cohortQuery.data}
              onSubmit={handleSubmit}
              onCancel={() => navigate(`/academic/cohorts/${cohortId}`)}
            />
          </div>
        )}
        {cohortQuery.data && (!yearsQuery.data || !programsQuery.data || !levelsQuery.data || !cohortsQuery.data) && (
          <AcademicLoadingState label={t("forms.loading")} />
        )}
      </AcademicQueryState>
    </AcademicFormLayout>
  );
}
