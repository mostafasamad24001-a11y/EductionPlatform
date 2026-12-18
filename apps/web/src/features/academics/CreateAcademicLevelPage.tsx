import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicWriteGate } from "./academic-gate";
import { useAcademicPrograms } from "./use-academic-programs";
import { useCreateAcademicLevel } from "./use-academic-levels";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicLevelForm } from "./AcademicLevelForm";
import { AcademicLoadingState } from "./AcademicErrorState";

export function CreateAcademicLevelPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { programId } = useParams<{ programId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const programsQuery = useAcademicPrograms();
  const createMutation = useCreateAcademicLevel();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await createMutation.mutateAsync(
      data as Parameters<typeof createMutation.mutateAsync>[0],
    );
    navigate(`/academic/programs/${programId}`);
  };

  if (programsQuery.isPending) {
    return (
      <AcademicFormLayout
        title={t("actions.createLevel")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("navigation.programs"), to: "/academic/programs" },
          { label: t("levels.new") },
        ]}
      >
        <AcademicLoadingState label={t("forms.loadingPrograms")} />
      </AcademicFormLayout>
    );
  }

  return (
    <AcademicFormLayout
      title={t("actions.createLevel")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.programs"), to: "/academic/programs" },
        { label: programId ?? t("program.title"), to: `/academic/programs/${programId}` },
        { label: t("levels.new") },
      ]}
    >
      <div key={gate.institutionId}>
        <AcademicLevelForm
          mode="create"
          programs={programsQuery.data?.academicPrograms ?? []}
          defaultProgramId={programId}
          onSubmit={handleSubmit}
          onCancel={() => navigate(`/academic/programs/${programId}`)}
        />
      </div>
    </AcademicFormLayout>
  );
}
