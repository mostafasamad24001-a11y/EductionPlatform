import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useCreateAcademicYear } from "./use-academic-years";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicYearForm } from "./AcademicYearForm";

export function CreateAcademicYearPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const navigate = useNavigate();
  const createMutation = useCreateAcademicYear();

  const handleSubmit = async (data: Record<string, unknown>) => {
    const result = await createMutation.mutateAsync(
      data as Parameters<typeof createMutation.mutateAsync>[0],
    );
    navigate(`/academic/years/${result.id}`);
  };

  return (
    <AcademicFormLayout
      title={t("actions.createYear")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.years"), to: "/academic/years" },
        { label: t("navigation.new") },
      ]}
    >
      <AcademicYearForm
        mode="create"
        onSubmit={handleSubmit}
        onCancel={() => navigate("/academic/years")}
      />
    </AcademicFormLayout>
  );
}
