import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useCreateAcademicProgram } from "./use-academic-programs";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicProgramForm } from "./AcademicProgramForm";

export function CreateAcademicProgramPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const navigate = useNavigate();
  const createMutation = useCreateAcademicProgram();

  const handleSubmit = async (data: Record<string, unknown>) => {
    const result = await createMutation.mutateAsync(
      data as Parameters<typeof createMutation.mutateAsync>[0],
    );
    navigate(`/academic/programs/${result.id}`);
  };

  return (
    <AcademicFormLayout
      title={t("actions.createProgram")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.programs"), to: "/academic/programs" },
        { label: t("navigation.new") },
      ]}
    >
      <AcademicProgramForm
        mode="create"
        onSubmit={handleSubmit}
        onCancel={() => navigate("/academic/programs")}
      />
    </AcademicFormLayout>
  );
}
