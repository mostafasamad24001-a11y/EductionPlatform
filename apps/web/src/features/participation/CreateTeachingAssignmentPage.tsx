import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAcademicWriteGate } from "../academics/academic-gate";
import { useTeachingAssignments, useCreateTeachingAssignment } from "./use-teaching-assignments";
import { useSubjectOfferings } from "../academics/use-subject-offerings";
import { useSubjects } from "../academics/use-subjects";
import { useAcademicTerms } from "../academics/use-academic-terms";
import { AcademicFormLayout } from "../academics/AcademicFormLayout";
import { AcademicSelectField } from "../academics/AcademicSelectField";
import { AcademicLoadingState } from "../academics/AcademicErrorState";
import { AcademicWriteUnavailableError } from "../academics/academic-error-map";
import { mapParticipationError } from "./participation-error-map";
import { composeOfferingLabel } from "./participation-labels";

export function CreateTeachingAssignmentPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const assignmentsQuery = useTeachingAssignments();
  const offeringsQuery = useSubjectOfferings();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const createMutation = useCreateTeachingAssignment();

  const [institutionMembershipId, setInstitutionMembershipId] = useState("");
  const [subjectOfferingId, setSubjectOfferingId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const subjectMap = useMemo(
    () => new Map((subjectsQuery.data?.subjects ?? []).map((s) => [s.id, s.name])),
    [subjectsQuery.data],
  );
  const termMap = useMemo(
    () => new Map((termsQuery.data?.academicTerms ?? []).map((t) => [t.id, t.name])),
    [termsQuery.data],
  );

  const offeringOptions = useMemo(() => {
    return (offeringsQuery.data?.subjectOfferings ?? [])
      .filter((o) => o.status === "active")
      .map((o) => ({
        value: o.id,
        label: composeOfferingLabel(o, subjectMap, termMap, new Map()),
      }));
  }, [offeringsQuery.data, subjectMap, termMap]);

  const queries = [assignmentsQuery, offeringsQuery, subjectsQuery, termsQuery];
  const isPending = queries.some((q) => q.isPending);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const fieldErrors: Record<string, string> = {};
    if (!institutionMembershipId) fieldErrors["institutionMembershipId"] = t("validation.teacherRequired");
    if (!subjectOfferingId) fieldErrors["subjectOfferingId"] = t("validation.offeringRequired");
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }

    setPending(true);
    try {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      const result = await createMutation.mutateAsync({
        institutionMembershipId,
        subjectOfferingId,
      });
      navigate(`/academic/participation/assignments/${result.id}`);
    } catch (err) {
      setServerError(mapParticipationError(err));
    } finally {
      setPending(false);
    }
  };

  if (isPending) {
    return (
      <AcademicFormLayout
        title={t("forms.createTeachingTitle")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.teachingAssignments"), to: "/academic/participation/assignments" },
          { label: t("navigation.new") },
        ]}
      >
        <AcademicLoadingState label={t("forms.loading")} />
      </AcademicFormLayout>
    );
  }

  return (
    <AcademicFormLayout
      title={t("forms.createTeachingTitle")}
      breadcrumbs={[
        { label: t("navigation.title"), to: "/academic/participation" },
        { label: t("navigation.teachingAssignments"), to: "/academic/participation/assignments" },
        { label: t("navigation.new") },
      ]}
    >
      <div key={gate.institutionId}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void handleSubmit(e); }} className="space-y-4">
          {serverError && (
            <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
              {serverError}
            </div>
          )}

          <AcademicSelectField
            label={t("forms.teacherMembership")}
            value={institutionMembershipId}
            onChange={setInstitutionMembershipId}
            options={[]}
            required
            placeholder={t("forms.pasteMembership")}
            error={errors["institutionMembershipId"]}
          />

          <AcademicSelectField
            label={t("forms.subjectOffering")}
            value={subjectOfferingId}
            onChange={setSubjectOfferingId}
            options={offeringOptions}
            required
            placeholder={t("forms.selectOffering")}
            error={errors["subjectOfferingId"]}
          />

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => navigate("/academic/participation/assignments")}
              disabled={pending}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {t("actions.cancel")}
            </button>
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {pending ? t("actions.creating") : t("actions.createAssignment")}
            </button>
          </div>
        </form>
      </div>
    </AcademicFormLayout>
  );
}
