import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useCreateSubject } from "./use-subjects";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { SubjectForm } from "./SubjectForm";

export function CreateSubjectPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const navigate = useNavigate();
  const createMutation = useCreateSubject();

  const handleSubmit = async (data: Record<string, unknown>) => {
    const result = await createMutation.mutateAsync(
      data as Parameters<typeof createMutation.mutateAsync>[0],
    );
    navigate(`/academic/subjects/${result.id}`);
  };

  return (
    <AcademicFormLayout
      title={t("subjects.create")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("subjects.title"), to: "/academic/subjects" },
        { label: t("navigation.new") },
      ]}
    >
      <SubjectForm
        mode="create"
        onSubmit={handleSubmit}
        onCancel={() => navigate("/academic/subjects")}
      />
    </AcademicFormLayout>
  );
}
