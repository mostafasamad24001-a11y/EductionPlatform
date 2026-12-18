import { useState, useMemo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type {
  AcademicYearResponse,
  AcademicProgramResponse,
  AcademicLevelResponse,
  AcademicCohortResponse,
} from "@education-template/shared";
import { createAcademicCohortRequestSchema } from "@education-template/shared";
import { AcademicTextField } from "./AcademicTextField";
import { AcademicNumberField } from "./AcademicNumberField";
import { AcademicStatusField } from "./AcademicStatusField";
import { AcademicSelectField } from "./AcademicSelectField";
import { mapAcademicError } from "./academic-error-map";

interface AcademicCohortFormProps {
  mode: "create" | "edit";
  years: readonly AcademicYearResponse[];
  programs: readonly AcademicProgramResponse[];
  levels: readonly AcademicLevelResponse[];
  cohorts: readonly AcademicCohortResponse[];
  initialValues?: AcademicCohortResponse;
  /**
   * Institution-configured default academic year (Phase 3, Prompt 8). Applied
   * in create mode only, only when that year actually exists in `years`, and
   * never over a selection the user has already made — so an effective-settings
   * response that lands after first paint still fills an untouched field.
   */
  defaultYearId?: string | null;
  onSubmit: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}

export function AcademicCohortForm({
  mode,
  years,
  programs,
  levels,
  cohorts,
  initialValues,
  defaultYearId,
  onSubmit,
  onCancel,
}: AcademicCohortFormProps): React.JSX.Element {
  const { t } = useTranslation("academics");
  const applicableDefaultYearId =
    mode === "create" &&
    defaultYearId &&
    years.some((year) => year.id === defaultYearId)
      ? defaultYearId
      : "";
  const [academicYearId, setAcademicYearId] = useState(
    initialValues?.academicYearId ?? applicableDefaultYearId,
  );
  const yearTouchedRef = useRef(false);

  useEffect(() => {
    if (!applicableDefaultYearId || yearTouchedRef.current) return;
    setAcademicYearId((current) => current || applicableDefaultYearId);
  }, [applicableDefaultYearId]);
  const [academicProgramId, setAcademicProgramId] = useState(
    initialValues?.academicProgramId ?? "",
  );
  const [academicLevelId, setAcademicLevelId] = useState(
    initialValues?.academicLevelId ?? "",
  );
  const [parentCohortId, setParentCohortId] = useState(
    initialValues?.parentCohortId ?? "",
  );
  const [name, setName] = useState(initialValues?.name ?? "");
  const [capacity, setCapacity] = useState(
    initialValues?.capacity?.toString() ?? "",
  );
  const [status, setStatus] = useState<"active" | "archived">(
    initialValues?.status ?? "active",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const yearOptions = useMemo(
    () => years.map((y) => ({ value: y.id, label: y.name })),
    [years],
  );

  const programOptions = useMemo(
    () => programs.map((p) => ({ value: p.id, label: p.name })),
    [programs],
  );

  // Level options: only levels for selected program
  const levelOptions = useMemo(() => {
    if (!academicProgramId) return [];
    return levels
      .filter((l) => l.academicProgramId === academicProgramId)
      .map((l) => ({ value: l.id, label: l.name }));
  }, [levels, academicProgramId]);

  // Parent cohort options: same year, exclude self on edit
  const parentOptions = useMemo(() => {
    return cohorts
      .filter(
        (c) =>
          c.academicYearId === academicYearId &&
          (mode === "create" || c.id !== initialValues?.id),
      )
      .map((c) => ({ value: c.id, label: c.name }));
  }, [cohorts, academicYearId, mode, initialValues?.id]);

  // Clear level when the program selection CHANGES (never on mount — that
  // would wipe the prefilled level of an edit form; ref-prev pattern is
  // StrictMode double-invoke safe).
  const prevProgramId = useRef(academicProgramId);
  useEffect(() => {
    if (prevProgramId.current === academicProgramId) return;
    prevProgramId.current = academicProgramId;
    setAcademicLevelId("");
  }, [academicProgramId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const parsedCapacity = capacity.trim() === "" ? null : Number(capacity);
    if (parsedCapacity !== null && (Number.isNaN(parsedCapacity) || parsedCapacity < 1)) {
      setErrors({ capacity: t("errors.capacityPositiveInteger") });
      return;
    }

    const raw = {
      academicYearId,
      academicProgramId: academicProgramId || null,
      academicLevelId: academicLevelId || null,
      parentCohortId: parentCohortId || null,
      name,
      capacity: parsedCapacity,
      status,
    };
    const result = createAcademicCohortRequestSchema.safeParse(raw);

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
        label={t("fields.academicYear")}
        value={academicYearId}
        onChange={(value) => {
          yearTouchedRef.current = true;
          setAcademicYearId(value);
        }}
        options={yearOptions}
        required
        placeholder={t("form.cohortYearPlaceholder")}
        error={errors["academicYearId"]}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AcademicSelectField
          label={t("fields.program")}
          value={academicProgramId}
          onChange={setAcademicProgramId}
          options={programOptions}
          placeholder={t("form.cohortProgramOptional")}
          error={errors["academicProgramId"]}
        />
        <AcademicSelectField
          label={t("fields.level")}
          value={academicLevelId}
          onChange={setAcademicLevelId}
          options={levelOptions}
          disabled={!academicProgramId}
          placeholder={
            academicProgramId
              ? t("form.selectLevel")
              : t("form.selectProgramFirst")
          }
          error={errors["academicLevelId"]}
        />
      </div>

      <AcademicSelectField
        label={t("fields.parentCohort")}
        value={parentCohortId}
        onChange={setParentCohortId}
        options={parentOptions}
        placeholder={t("form.cohortParentOptional")}
        error={errors["parentCohortId"]}
      />

      <AcademicTextField
        label={t("fields.name")}
        value={name}
        onChange={setName}
        required
        error={errors["name"]}
        placeholder={t("form.cohortNameExample")}
      />

      <AcademicNumberField
        label={t("fields.capacity")}
        value={capacity}
        onChange={setCapacity}
        min={1}
        error={errors["capacity"]}
        placeholder={t("form.optional")}
      />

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
              ? t("cohorts.create")
              : t("actions.saveChanges")}
        </button>
      </div>
    </form>
  );
}
