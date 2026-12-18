import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { AcademicYearResponse, AcademicTermResponse } from "@education-template/shared";
import { createAcademicTermRequestSchema } from "@education-template/shared";
import { AcademicTextField } from "./AcademicTextField";
import { AcademicDateField } from "./AcademicDateField";
import { AcademicNumberField } from "./AcademicNumberField";
import { AcademicStatusField } from "./AcademicStatusField";
import { AcademicSelectField } from "./AcademicSelectField";
import { mapAcademicError } from "./academic-error-map";
import { formatAcademicDate } from "./format-date";

interface AcademicTermFormProps {
  mode: "create" | "edit";
  years: readonly AcademicYearResponse[];
  initialValues?: AcademicTermResponse;
  defaultYearId?: string;
  onSubmit: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}

export function AcademicTermForm({
  mode,
  years,
  initialValues,
  defaultYearId,
  onSubmit,
  onCancel,
}: AcademicTermFormProps): React.JSX.Element {
  const { t } = useTranslation("academics");
  const [academicYearId, setAcademicYearId] = useState(
    initialValues?.academicYearId ?? defaultYearId ?? "",
  );
  const [sequence, setSequence] = useState(
    initialValues?.sequence?.toString() ?? "",
  );
  const [name, setName] = useState(initialValues?.name ?? "");
  const [startDate, setStartDate] = useState(initialValues?.startDate ?? "");
  const [endDate, setEndDate] = useState(initialValues?.endDate ?? "");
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

  const selectedYear = useMemo(
    () => years.find((y) => y.id === academicYearId),
    [years, academicYearId],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const parsedSequence = Number(sequence);
    if (Number.isNaN(parsedSequence) || parsedSequence < 1) {
      setErrors({ sequence: t("errors.sequencePositiveInteger") });
      return;
    }

    const raw = {
      academicYearId,
      sequence: parsedSequence,
      name,
      startDate,
      endDate,
      status,
    };
    const result = createAcademicTermRequestSchema.safeParse(raw);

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
        onChange={setAcademicYearId}
        options={yearOptions}
        required
        placeholder={t("form.cohortYearPlaceholder")}
        error={errors["academicYearId"]}
      />

      {selectedYear && (
        <p className="text-xs text-gray-500">
          {t("form.yearDates", {
            start: formatAcademicDate(selectedYear.startDate),
            end: formatAcademicDate(selectedYear.endDate),
          })}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AcademicNumberField
          label={t("fields.sequenceHeader")}
          value={sequence}
          onChange={setSequence}
          required
          min={1}
          error={errors["sequence"]}
          placeholder="1"
        />
        <AcademicTextField
          label={t("fields.name")}
          value={name}
          onChange={setName}
          required
          error={errors["name"]}
          placeholder={t("form.termNameExample")}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AcademicDateField
          label={t("fields.startDate")}
          value={startDate}
          onChange={setStartDate}
          required
          error={errors["startDate"]}
          min={selectedYear?.startDate || undefined}
          max={selectedYear?.endDate || undefined}
        />
        <AcademicDateField
          label={t("fields.endDate")}
          value={endDate}
          onChange={setEndDate}
          required
          error={errors["endDate"]}
          min={startDate || selectedYear?.startDate || undefined}
          max={selectedYear?.endDate || undefined}
        />
      </div>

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
              ? t("actions.createTerm")
              : t("actions.saveChanges")}
        </button>
      </div>
    </form>
  );
}
