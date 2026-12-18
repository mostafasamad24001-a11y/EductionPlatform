import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicLevel, useUpdateAcademicLevel } from "./use-academic-levels";
import { useAcademicPrograms } from "./use-academic-programs";
import { useAcademicWriteGate } from "./academic-gate";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicLevelForm } from "./AcademicLevelForm";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicLoadingState } from "./AcademicErrorState";

export function EditAcademicLevelPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { programId, levelId } = useParams<{ programId: string; levelId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const levelQuery = useAcademicLevel(levelId);
  const programsQuery = useAcademicPrograms();
  const updateMutation = useUpdateAcademicLevel();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await updateMutation.mutateAsync({
      id: levelId!,
      input: data as Parameters<typeof updateMutation.mutateAsync>[0]["input"],
    });
    navigate(`/academic/programs/${programId}`);
  };

  return (
    <AcademicFormLayout
      title={t("levels.editTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.programs"), to: "/academic/programs" },
        { label: programId ?? t("program.resourceFallback"), to: `/academic/programs/${programId}` },
        { label: levelQuery.data?.name ?? t("program.levelFallback"), to: `/academic/programs/${programId}/levels/${levelId}/edit` },
        { label: t("actions.edit") },
      ]}
    >
      <AcademicQueryState query={levelQuery} loadingLabel={t("forms.loading")}>
        {levelQuery.data && programsQuery.data && (
          <div key={`${gate.institutionId}:${levelId}`}>
            <AcademicLevelForm
              mode="edit"
              programs={programsQuery.data.academicPrograms}
              initialValues={levelQuery.data}
              onSubmit={handleSubmit}
              onCancel={() => navigate(`/academic/programs/${programId}`)}
            />
          </div>
        )}
        {levelQuery.data && !programsQuery.data && (
          <AcademicLoadingState label={t("forms.loadingPrograms")} />
        )}
      </AcademicQueryState>
    </AcademicFormLayout>
  );
}
