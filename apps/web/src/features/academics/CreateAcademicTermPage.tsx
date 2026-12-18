import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicWriteGate } from "./academic-gate";
import { useAcademicYears } from "./use-academic-years";
import { useCreateAcademicTerm } from "./use-academic-terms";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { AcademicTermForm } from "./AcademicTermForm";
import { AcademicLoadingState } from "./AcademicErrorState";

export function CreateAcademicTermPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { yearId } = useParams<{ yearId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const yearsQuery = useAcademicYears();
  const createMutation = useCreateAcademicTerm();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await createMutation.mutateAsync(
      data as Parameters<typeof createMutation.mutateAsync>[0],
    );
    navigate(`/academic/years/${yearId}`);
  };

  if (yearsQuery.isPending) {
    return (
      <AcademicFormLayout
        title={t("actions.createTerm")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("navigation.years"), to: "/academic/years" },
          { label: t("terms.new") },
        ]}
      >
        <AcademicLoadingState label={t("forms.loadingYears")} />
      </AcademicFormLayout>
    );
  }

  return (
    <AcademicFormLayout
      title={t("actions.createTerm")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("navigation.years"), to: "/academic/years" },
        { label: yearId ?? t("year.title"), to: `/academic/years/${yearId}` },
        { label: t("terms.new") },
      ]}
    >
      <div key={gate.institutionId}>
        <AcademicTermForm
          mode="create"
          years={yearsQuery.data?.academicYears ?? []}
          defaultYearId={yearId}
          onSubmit={handleSubmit}
          onCancel={() => navigate(`/academic/years/${yearId}`)}
        />
      </div>
    </AcademicFormLayout>
  );
}
