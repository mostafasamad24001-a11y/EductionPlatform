import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAcademicWriteGate } from "../academics/academic-gate";
import { useAcademicCohorts } from "../academics/use-academic-cohorts";
import { useCreateAcademicEnrollment } from "./use-academic-enrollments";
import { AcademicFormLayout } from "../academics/AcademicFormLayout";
import { AcademicSelectField } from "../academics/AcademicSelectField";
import { AcademicLoadingState } from "../academics/AcademicErrorState";
import { AcademicWriteUnavailableError } from "../academics/academic-error-map";
import { mapParticipationError } from "./participation-error-map";
import { composeCohortLabel } from "./participation-labels";
import { useAcademicYears } from "../academics/use-academic-years";
import { useAcademicPrograms } from "../academics/use-academic-programs";
import { useAcademicLevels } from "../academics/use-academic-levels";

export function CreateAcademicEnrollmentPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const navigate = useNavigate();
  const gate = useAcademicWriteGate();
  const cohortsQuery = useAcademicCohorts();
  const yearsQuery = useAcademicYears();
  const programsQuery = useAcademicPrograms();
  const levelsQuery = useAcademicLevels();
  const createMutation = useCreateAcademicEnrollment();

  const [institutionMembershipId, setInstitutionMembershipId] = useState("");
  const [academicCohortId, setAcademicCohortId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const yearNames = useMemo(
    () => new Map((yearsQuery.data?.academicYears ?? []).map((y) => [y.id, y.name])),
    [yearsQuery.data],
  );
  const programNames = useMemo(
    () => new Map((programsQuery.data?.academicPrograms ?? []).map((p) => [p.id, p.name])),
    [programsQuery.data],
  );
  const levelNames = useMemo(
    () => new Map((levelsQuery.data?.academicLevels ?? []).map((l) => [l.id, l.name])),
    [levelsQuery.data],
  );

  const cohortOptions = useMemo(() => {
    return (cohortsQuery.data?.academicCohorts ?? [])
      .filter((c) => c.status === "active")
      .map((c) => ({
        value: c.id,
        label: composeCohortLabel(c, yearNames, programNames, levelNames),
      }));
  }, [cohortsQuery.data, yearNames, programNames, levelNames]);

  const queries = [cohortsQuery, yearsQuery, programsQuery, levelsQuery];
  const isPending = queries.some((q) => q.isPending);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const fieldErrors: Record<string, string> = {};
    if (!institutionMembershipId) fieldErrors["institutionMembershipId"] = t("validation.studentRequired");
    if (!academicCohortId) fieldErrors["academicCohortId"] = t("validation.cohortRequired");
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
        academicCohortId,
      });
      navigate(`/academic/participation/enrollments/${result.id}`);
    } catch (err) {
      setServerError(mapParticipationError(err));
    } finally {
      setPending(false);
    }
  };

  if (isPending) {
    return (
      <AcademicFormLayout
        title={t("forms.createAcademicTitle")}
        breadcrumbs={[
          { label: t("navigation.title"), to: "/academic/participation" },
          { label: t("navigation.academicEnrollments"), to: "/academic/participation/enrollments" },
          { label: t("navigation.new") },
        ]}
      >
        <AcademicLoadingState label={t("forms.loading")} />
      </AcademicFormLayout>
    );
  }

  return (
    <AcademicFormLayout
      title={t("forms.createAcademicTitle")}
      breadcrumbs={[
        { label: t("navigation.title"), to: "/academic/participation" },
        { label: t("navigation.academicEnrollments"), to: "/academic/participation/enrollments" },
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
            label={t("forms.studentMembership")}
            value={institutionMembershipId}
            onChange={setInstitutionMembershipId}
            options={[]}
            required
            placeholder={t("forms.pasteMembership")}
            error={errors["institutionMembershipId"]}
          />

          <AcademicSelectField
            label={t("fields.cohort")}
            value={academicCohortId}
            onChange={setAcademicCohortId}
            options={cohortOptions}
            required
            placeholder={t("forms.selectCohort")}
            error={errors["academicCohortId"]}
          />

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => navigate("/academic/participation/enrollments")}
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
