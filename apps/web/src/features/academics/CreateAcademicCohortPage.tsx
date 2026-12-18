import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicWriteGate } from "./academic-gate";
import { useAcademicYears } from "./use-academic-years";
import { useAcademicPrograms } from "./use-academic-programs";
import { useAcademicLevels } from "./use-academic-levels";
import { useAcademicCohorts } from "./use-academic-cohorts";
import { useCreateAcademicCohort } from "./use-academic-cohorts";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicCohortForm } from "./AcademicCohortForm";
import { AcademicLoadingState } from "./AcademicErrorState";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";

export function CreateAcademicCohortPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const { settings } = useInstitutionSettings();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();
  const cohortsQuery = useAcademicCohorts();
  const createMutation = useCreateAcademicCohort();

  const handleSubmit = async (data: Record<string, unknown>) => {
    const result = await createMutation.mutateAsync(
      data as Parameters<typeof createMutation.mutateAsync>[0],
    );
    navigate(`/academic/cohorts/${result.id}`);
  };

  if (yearsQuery.isPending || programsQuery.isPending || levelsQuery.isPending || cohortsQuery.isPending) {
    return (
      <AcademicFormLayout
        title={t("cohorts.create")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("cohorts.title"), to: "/academic/cohorts" },
          { label: t("navigation.new") },
        ]}
      >
        <AcademicLoadingState label={t("forms.loading")} />
      </AcademicFormLayout>
    );
  }

  return (
    <AcademicFormLayout
      title={t("cohorts.create")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("cohorts.title"), to: "/academic/cohorts" },
        { label: t("navigation.new") },
      ]}
    >
      <div key={gate.institutionId}>
        <AcademicCohortForm
          mode="create"
          years={yearsQuery.data?.academicYears ?? []}
          programs={programsQuery.data?.academicPrograms ?? []}
          levels={levelsQuery.data?.academicLevels ?? []}
          cohorts={cohortsQuery.data?.academicCohorts ?? []}
          defaultYearId={settings.defaultAcademicYearId}
          onSubmit={handleSubmit}
          onCancel={() => navigate("/academic/cohorts")}
        />
      </div>
    </AcademicFormLayout>
  );
}
