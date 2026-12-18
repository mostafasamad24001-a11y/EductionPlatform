import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicTerm, useUpdateAcademicTerm } from "./use-academic-terms";
import { useAcademicYears } from "./use-academic-years";
import { useAcademicWriteGate } from "./academic-gate";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicTermForm } from "./AcademicTermForm";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicLoadingState } from "./AcademicErrorState";

export function EditAcademicTermPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { yearId, termId } = useParams<{ yearId: string; termId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const termQuery = useAcademicTerm(termId);
  const yearsQuery = useAcademicYears();
  const updateMutation = useUpdateAcademicTerm();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await updateMutation.mutateAsync({
      id: termId!,
      input: data as Parameters<typeof updateMutation.mutateAsync>[0]["input"],
    });
    navigate(`/academic/years/${yearId}`);
  };

  return (
    <AcademicFormLayout
      title={t("terms.editTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.years"), to: "/academic/years" },
        { label: yearId ?? t("year.resourceFallback"), to: `/academic/years/${yearId}` },
        { label: termQuery.data?.name ?? t("year.termFallback"), to: `/academic/years/${yearId}/terms/${termId}/edit` },
        { label: t("actions.edit") },
      ]}
    >
      <AcademicQueryState query={termQuery} loadingLabel={t("forms.loading")}>
        {termQuery.data && yearsQuery.data && (
          <div key={`${gate.institutionId}:${termId}`}>
            <AcademicTermForm
              mode="edit"
              years={yearsQuery.data.academicYears}
              initialValues={termQuery.data}
              onSubmit={handleSubmit}
              onCancel={() => navigate(`/academic/years/${yearId}`)}
            />
          </div>
        )}
        {termQuery.data && !yearsQuery.data && (
          <AcademicLoadingState label={t("forms.loadingYears")} />
        )}
      </AcademicQueryState>
    </AcademicFormLayout>
  );
}
