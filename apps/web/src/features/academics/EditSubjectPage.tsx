import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useSubject, useUpdateSubject } from "./use-subjects";
import { useAcademicWriteGate } from "./academic-gate";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { SubjectForm } from "./SubjectForm";
import { AcademicQueryState } from "./AcademicQueryState";

export function EditSubjectPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { subjectId } = useParams<{ subjectId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const subjectQuery = useSubject(subjectId);
  const updateMutation = useUpdateSubject();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await updateMutation.mutateAsync({
      id: subjectId!,
      input: data as Parameters<typeof updateMutation.mutateAsync>[0]["input"],
    });
    navigate(`/academic/subjects/${subjectId}`);
  };

  return (
    <AcademicFormLayout
      title={t("subjects.editTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("subjects.title"), to: "/academic/subjects" },
        { label: subjectQuery.data?.name ?? t("subjects.resourceFallback"), to: `/academic/subjects/${subjectId}` },
        { label: t("actions.edit") },
      ]}
    >
      <AcademicQueryState query={subjectQuery} loadingLabel={t("subjects.loadingDetail")}>
        {subjectQuery.data && (
          <div key={`${gate.institutionId}:${subjectId}`}>
            <SubjectForm
              mode="edit"
              initialValues={subjectQuery.data}
              onSubmit={handleSubmit}
              onCancel={() => navigate(`/academic/subjects/${subjectId}`)}
            />
          </div>
        )}
      </AcademicQueryState>
    </AcademicFormLayout>
  );
}
