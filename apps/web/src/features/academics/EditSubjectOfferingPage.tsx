import { useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useSubjectOffering, useUpdateSubjectOffering } from "./use-subject-offerings";
import { useSubjects } from "./use-subjects";
import { useAcademicTerms } from "./use-academic-terms";
import { useAcademicCohorts } from "./use-academic-cohorts";
import { useAcademicWriteGate } from "./academic-gate";
import { AcademicFormLayout } from "./AcademicFormLayout";
import { SubjectOfferingForm } from "./SubjectOfferingForm";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicLoadingState } from "./AcademicErrorState";

export function EditSubjectOfferingPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const { offeringId } = useParams<{ offeringId: string }>();
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const offeringQuery = useSubjectOffering(offeringId);
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const cohortsQuery = useAcademicCohorts();
  const updateMutation = useUpdateSubjectOffering();

  const handleSubmit = async (data: Record<string, unknown>) => {
    await updateMutation.mutateAsync({
      id: offeringId!,
      input: data as Parameters<typeof updateMutation.mutateAsync>[0]["input"],
    });
    navigate(`/academic/offerings/${offeringId}`);
  };

  return (
    <AcademicFormLayout
      title={t("offerings.editTitle")}
      breadcrumbs={[
        { label: t("navigation.academic"), to: "/academic" },
        { label: t("offerings.title"), to: "/academic/offerings" },
        { label: t("offerings.resourceFallback"), to: `/academic/offerings/${offeringId}` },
        { label: t("actions.edit") },
      ]}
    >
      <AcademicQueryState query={offeringQuery} loadingLabel={t("offerings.loadingDetail")}>
        {offeringQuery.data && subjectsQuery.data && termsQuery.data && cohortsQuery.data && (
          <div key={`${gate.institutionId}:${offeringId}`}>
            <SubjectOfferingForm
              mode="edit"
              subjects={subjectsQuery.data.subjects}
              terms={termsQuery.data.academicTerms}
              cohorts={cohortsQuery.data.academicCohorts}
              initialValues={offeringQuery.data}
              onSubmit={handleSubmit}
              onCancel={() => navigate(`/academic/offerings/${offeringId}`)}
            />
          </div>
        )}
        {offeringQuery.data && (!subjectsQuery.data || !termsQuery.data || !cohortsQuery.data) && (
          <AcademicLoadingState label={t("forms.loading")} />
        )}
      </AcademicQueryState>
    </AcademicFormLayout>
  );
}
