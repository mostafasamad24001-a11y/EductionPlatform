import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAcademicWriteGate } from "../academics/academic-gate";
import { useAcademicEnrollments } from "./use-academic-enrollments";
import { useSubjectOfferings } from "../academics/use-subject-offerings";
import { useCreateOfferingEnrollment } from "./use-offering-enrollments";
import { AcademicFormLayout } from "../academics/AcademicFormLayout";
import { AcademicSelectField } from "../academics/AcademicSelectField";
import { AcademicLoadingState } from "../academics/AcademicErrorState";
import { AcademicWriteUnavailableError } from "../academics/academic-error-map";
import { mapParticipationError } from "./participation-error-map";
import { useParticipationIdentityMap } from "./use-participation-identity-map";
import { useSubjects } from "../academics/use-subjects";
import { useAcademicTerms } from "../academics/use-academic-terms";
import { composeOfferingLabel } from "./participation-labels";

export function CreateOfferingEnrollmentPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const enrollmentsQuery = useAcademicEnrollments({ status: "active" });
  const offeringsQuery = useSubjectOfferings();
  const subjectsQuery = useSubjects();
  const termsQuery = useAcademicTerms();
  const createMutation = useCreateOfferingEnrollment();

  const [subjectOfferingId, setSubjectOfferingId] = useState("");
  const [academicEnrollmentId, setAcademicEnrollmentId] = useState("");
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

  const selectedOffering = useMemo(
    () => (offeringsQuery.data?.subjectOfferings ?? []).find((o) => o.id === subjectOfferingId),
    [offeringsQuery.data, subjectOfferingId],
  );

  const offeringOptions = useMemo(() => {
    return (offeringsQuery.data?.subjectOfferings ?? [])
      .filter((o) => o.status === "active")
      .map((o) => ({
        value: o.id,
        label: composeOfferingLabel(o, subjectMap, termMap, new Map()),
      }));
  }, [offeringsQuery.data, subjectMap, termMap]);

  // Filter AE options by cohort derived from selected offering
  const aeOptions = useMemo(() => {
    if (!selectedOffering) return [];
    const aes = (enrollmentsQuery.data?.academicEnrollments ?? []).filter(
      (ae) => ae.academicCohortId === selectedOffering.academicCohortId && ae.status === "active",
    );
    return aes.map((ae) => ({
      value: ae.id,
      label: ae.institutionMembershipId.slice(0, 8) + "…",
    }));
  }, [enrollmentsQuery.data, selectedOffering]);

  const membershipIds = useMemo(() => {
    if (!selectedOffering) return [];
    return (enrollmentsQuery.data?.academicEnrollments ?? [])
      .filter((ae) => ae.academicCohortId === selectedOffering.academicCohortId && ae.status === "active")
      .map((ae) => ae.institutionMembershipId);
  }, [enrollmentsQuery.data, selectedOffering]);
  const { identities } = useParticipationIdentityMap(membershipIds);

  const enrichedAeOptions = useMemo(() => {
    return aeOptions.map((opt) => {
      const ae = (enrollmentsQuery.data?.academicEnrollments ?? []).find((e) => e.id === opt.value);
      const member = ae ? identities.get(ae.institutionMembershipId) : undefined;
      return {
        value: opt.value,
        label: member?.displayName ?? opt.label,
      };
    });
  }, [aeOptions, enrollmentsQuery.data, identities]);

  const queries = [enrollmentsQuery, offeringsQuery, subjectsQuery, termsQuery];
  const isPending = queries.some((q) => q.isPending);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const fieldErrors: Record<string, string> = {};
    if (!subjectOfferingId) fieldErrors["subjectOfferingId"] = t("validation.offeringRequired");
    if (!academicEnrollmentId) fieldErrors["academicEnrollmentId"] = t("validation.academicEnrollmentRequired");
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
        academicEnrollmentId,
        subjectOfferingId,
      });
      navigate(`/academic/participation/offerings/${result.id}`);
    } catch (err) {
      setServerError(mapParticipationError(err));
    } finally {
      setPending(false);
    }
  };

  if (isPending) {
    return (
      <AcademicFormLayout
        title={t("forms.createOfferingTitle")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.offeringEnrollments"), to: "/academic/participation/offerings" },
          { label: t("navigation.new") },
        ]}
      >
        <AcademicLoadingState label={t("forms.loading")} />
      </AcademicFormLayout>
    );
  }

  return (
    <AcademicFormLayout
      title={t("forms.createOfferingTitle")}
      breadcrumbs={[
        { label: t("navigation.title"), to: "/academic/participation" },
        { label: t("navigation.offeringEnrollments"), to: "/academic/participation/offerings" },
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
            label={t("forms.subjectOffering")}
            value={subjectOfferingId}
            onChange={(val) => {
              setSubjectOfferingId(val);
              setAcademicEnrollmentId("");
            }}
            options={offeringOptions}
            required
            placeholder={t("forms.selectOffering")}
            error={errors["subjectOfferingId"]}
          />

          <AcademicSelectField
            label={t("forms.academicEnrollment")}
            value={academicEnrollmentId}
            onChange={setAcademicEnrollmentId}
            options={enrichedAeOptions}
            required
            disabled={!subjectOfferingId}
            placeholder={
              subjectOfferingId
                ? t("forms.selectEnrollment")
                : t("forms.selectOfferingFirst")
            }
            error={errors["academicEnrollmentId"]}
          />

          {subjectOfferingId && enrichedAeOptions.length === 0 && (
            <p className="text-xs text-gray-500">
              {t("forms.noActiveEnrollments")}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => navigate("/academic/participation/offerings")}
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
              {pending ? t("actions.creating") : t("navigation.createEnrollment")}
            </button>
          </div>
        </form>
      </div>
    </AcademicFormLayout>
  );
}
