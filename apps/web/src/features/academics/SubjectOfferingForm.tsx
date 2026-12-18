import { useState, useMemo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import type {
  AcademicSubjectResponse,
  AcademicTermResponse,
  AcademicCohortResponse,
  SubjectOfferingResponse,
} from "@education-template/shared";
import { createSubjectOfferingRequestSchema } from "@education-template/shared";
import { AcademicStatusField } from "./AcademicStatusField";
import { AcademicSelectField } from "./AcademicSelectField";
import { mapAcademicError } from "./academic-error-map";

interface SubjectOfferingFormProps {
  mode: "create" | "edit";
  subjects: readonly AcademicSubjectResponse[];
  terms: readonly AcademicTermResponse[];
  cohorts: readonly AcademicCohortResponse[];
  initialValues?: SubjectOfferingResponse;
  onSubmit: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}

export function SubjectOfferingForm({
  mode,
  subjects,
  terms,
  cohorts,
  initialValues,
  onSubmit,
  onCancel,
}: SubjectOfferingFormProps): React.JSX.Element {
  const { t } = useTranslation("academics");
  const [subjectId, setSubjectId] = useState(initialValues?.subjectId ?? "");
  const [academicTermId, setAcademicTermId] = useState(
    initialValues?.academicTermId ?? "",
  );
  const [academicCohortId, setAcademicCohortId] = useState(
    initialValues?.academicCohortId ?? "",
  );
  const [status, setStatus] = useState<"active" | "archived">(
    initialValues?.status ?? "active",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const subjectOptions = useMemo(
    () => subjects.map((s) => ({ value: s.id, label: s.name })),
    [subjects],
  );

  const termOptions = useMemo(
    () => terms.map((t) => ({ value: t.id, label: t.name })),
    [terms],
  );

  // Derive year from selected term
  const selectedTerm = useMemo(
    () => terms.find((t) => t.id === academicTermId),
    [terms, academicTermId],
  );

  // Filter cohorts to same academic year as selected term
  const cohortOptions = useMemo(() => {
    if (!selectedTerm) return [];
    return cohorts
      .filter((c) => c.academicYearId === selectedTerm.academicYearId)
      .map((c) => ({ value: c.id, label: c.name }));
  }, [cohorts, selectedTerm]);

  // Clear incompatible cohort when term changes
  useEffect(() => {
    if (!selectedTerm || !academicCohortId) return;
    const cohortBelongsToYear = cohorts.some(
      (c) =>
        c.id === academicCohortId &&
        c.academicYearId === selectedTerm.academicYearId,
    );
    if (!cohortBelongsToYear) {
      setAcademicCohortId("");
    }
  }, [selectedTerm, academicCohortId, cohorts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const raw = { subjectId, academicTermId, academicCohortId, status };
    const result = createSubjectOfferingRequestSchema.safeParse(raw);

    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as string | undefined;
        if (field) fieldErrors[field] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setPending(true);
    try {
      await onSubmit(result.data);
    } catch (err) {
      setServerError(mapAcademicError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void handleSubmit(e); }} className="space-y-4">
      {serverError && (
        <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {serverError}
        </div>
      )}

      <AcademicSelectField
        label={t("fields.subject")}
        value={subjectId}
        onChange={setSubjectId}
        options={subjectOptions}
        required
        placeholder={t("form.selectSubject")}
        error={errors["subjectId"]}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AcademicSelectField
          label={t("fields.term")}
          value={academicTermId}
          onChange={setAcademicTermId}
          options={termOptions}
          required
          placeholder={t("form.selectTerm")}
          error={errors["academicTermId"]}
        />
        <AcademicSelectField
          label={t("fields.cohort")}
          value={academicCohortId}
          onChange={setAcademicCohortId}
          options={cohortOptions}
          required
          disabled={!academicTermId}
          placeholder={
            academicTermId
              ? t("form.selectCohort")
              : t("form.selectTermFirst")
          }
          error={errors["academicCohortId"]}
        />
      </div>

      {selectedTerm && (
        <p className="text-xs text-gray-500">
          {t("form.termYearContext", {
            year: selectedTerm.academicYearId.slice(0, 8),
          })}
        </p>
      )}

      <AcademicStatusField
        label={t("fields.status")}
        value={status}
        onChange={setStatus}
      />

      <div className="flex justify-end gap-3 pt-4">
        <button
          type="button"
          onClick={onCancel}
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
          {pending
            ? mode === "create"
              ? t("actions.creating")
              : t("actions.saving")
            : mode === "create"
              ? t("offerings.create")
              : t("actions.saveChanges")}
        </button>
      </div>
    </form>
  );
}
