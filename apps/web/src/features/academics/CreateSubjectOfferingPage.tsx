import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAcademicWriteGate } from "./academic-gate";
import { useSubjects } from "./use-subjects";
import { useAcademicTerms } from "./use-academic-terms";
import { useAcademicCohorts } from "./use-academic-cohorts";
import { useCreateSubjectOffering } from "./use-subject-offerings";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { SubjectOfferingForm } from "./SubjectOfferingForm";
import { AcademicLoadingState } from "./AcademicErrorState";

export function CreateSubjectOfferingPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();
  const createMutation = useCreateSubjectOffering();

  const handleSubmit = async (data: Record<string, unknown>) => {
    const result = await createMutation.mutateAsync(
      data as Parameters<typeof createMutation.mutateAsync>[0],
    );
    navigate(`/academic/offerings/${result.id}`);
  };

  if (subjectsQuery.isPending || termsQuery.isPending || cohortsQuery.isPending) {
    return (
      <AcademicFormLayout
        title={t("offerings.createTitle")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("offerings.title"), to: "/academic/offerings" },
          { label: t("navigation.new") },
        ]}
      >
        <AcademicLoadingState label={t("forms.loading")} />
      </AcademicFormLayout>
    );
  }

  return (
    <AcademicFormLayout
      title={t("offerings.createTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("offerings.title"), to: "/academic/offerings" },
        { label: t("navigation.new") },
      ]}
    >
      <div key={gate.institutionId}>
        <SubjectOfferingForm
          mode="create"
          subjects={subjectsQuery.data?.subjects ?? []}
          terms={termsQuery.data?.academicTerms ?? []}
          cohorts={cohortsQuery.data?.academicCohorts ?? []}
          onSubmit={handleSubmit}
          onCancel={() => navigate("/academic/offerings")}
        />
      </div>
    </AcademicFormLayout>
  );
}
