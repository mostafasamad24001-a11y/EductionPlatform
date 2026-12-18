import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AcademicYearResponse } from "@education-template/shared";
import { createAcademicYearRequestSchema } from "@education-template/shared";
import { AcademicTextField } from "./AcademicTextField";
import { AcademicDateField } from "./AcademicDateField";
import { AcademicStatusField } from "./AcademicStatusField";
import { mapAcademicError } from "./academic-error-map";

interface AcademicYearFormProps {
  mode: "create" | "edit";
  initialValues?: AcademicYearResponse;
  onSubmit: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}

export function AcademicYearForm({
  mode,
  initialValues,
  onSubmit,
  onCancel,
}: AcademicYearFormProps): React.JSX.Element {
  const { t } = useTranslation("academics");
  const [name, setName] = useState(initialValues?.name ?? "");
  const [startDate, setStartDate] = useState(initialValues?.startDate ?? "");
  const [endDate, setEndDate] = useState(initialValues?.endDate ?? "");
  const [status, setStatus] = useState<"active" | "archived">(
    initialValues?.status ?? "active",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const raw = { name, startDate, endDate, status };
    const result = createAcademicYearRequestSchema.safeParse(raw);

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

      <AcademicTextField
        label={t("fields.name")}
        value={name}
        onChange={setName}
        required
        error={errors["name"]}
        placeholder={t("form.yearNameExample")}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AcademicDateField
          label={t("fields.startDate")}
          value={startDate}
          onChange={setStartDate}
          required
          error={errors["startDate"]}
        />
        <AcademicDateField
          label={t("fields.endDate")}
          value={endDate}
          onChange={setEndDate}
          required
          error={errors["endDate"]}
          min={startDate || undefined}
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
              ? t("actions.createYear")
              : t("actions.saveChanges")}
        </button>
      </div>
    </form>
  );
}
