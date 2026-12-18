import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicYear, useUpdateAcademicYear } from "./use-academic-years";
import { useAcademicWriteGate } from "./academic-gate";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicYearForm } from "./AcademicYearForm";
import { AcademicQueryState } from "./AcademicQueryState";

export function EditAcademicYearPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { yearId } = useParams<{ yearId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const yearQuery = useAcademicYear(yearId);
  const updateMutation = useUpdateAcademicYear();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await updateMutation.mutateAsync({
      id: yearId!,
      input: data as Parameters<typeof updateMutation.mutateAsync>[0]["input"],
    });
    navigate(`/academic/years/${yearId}`);
  };

  return (
    <AcademicFormLayout
      title={t("year.editTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.years"), to: "/academic/years" },
        { label: yearQuery.data?.name ?? t("year.resourceFallback"), to: `/academic/years/${yearId}` },
        { label: t("actions.edit") },
      ]}
    >
      <AcademicQueryState query={yearQuery} loadingLabel={t("year.loading")}>
        {yearQuery.data && (
          <div key={`${gate.institutionId}:${yearId}`}>
            <AcademicYearForm
              mode="edit"
              initialValues={yearQuery.data}
              onSubmit={handleSubmit}
              onCancel={() => navigate(`/academic/years/${yearId}`)}
            />
          </div>
        )}
      </AcademicQueryState>
    </AcademicFormLayout>
  );
}
