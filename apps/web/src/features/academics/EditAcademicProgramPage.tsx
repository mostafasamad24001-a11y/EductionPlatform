import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicProgram, useUpdateAcademicProgram } from "./use-academic-programs";
import { useAcademicWriteGate } from "./academic-gate";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicProgramForm } from "./AcademicProgramForm";
import { AcademicQueryState } from "./AcademicQueryState";

export function EditAcademicProgramPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { programId } = useParams<{ programId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const programQuery = useAcademicProgram(programId);
  const updateMutation = useUpdateAcademicProgram();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await updateMutation.mutateAsync({
      id: programId!,
      input: data as Parameters<typeof updateMutation.mutateAsync>[0]["input"],
    });
    navigate(`/academic/programs/${programId}`);
  };

  return (
    <AcademicFormLayout
      title={t("program.editTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.programs"), to: "/academic/programs" },
        { label: programQuery.data?.name ?? t("program.resourceFallback"), to: `/academic/programs/${programId}` },
        { label: t("actions.edit") },
      ]}
    >
      <AcademicQueryState query={programQuery} loadingLabel={t("program.loading")}>
        {programQuery.data && (
          <div key={`${gate.institutionId}:${programId}`}>
            <AcademicProgramForm
              mode="edit"
              initialValues={programQuery.data}
              onSubmit={handleSubmit}
              onCancel={() => navigate(`/academic/programs/${programId}`)}
            />
          </div>
        )}
      </AcademicQueryState>
    </AcademicFormLayout>
  );
}
