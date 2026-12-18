import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type {
  AcademicProgramResponse,
  AcademicLevelResponse,
} from "@education-template/shared";
import { createAcademicLevelRequestSchema } from "@education-template/shared";
import { AcademicTextField } from "./AcademicTextField";
import { AcademicNumberField } from "./AcademicNumberField";
import { AcademicStatusField } from "./AcademicStatusField";
import { AcademicSelectField } from "./AcademicSelectField";
import { mapAcademicError } from "./academic-error-map";

interface AcademicLevelFormProps {
  mode: "create" | "edit";
  programs: readonly AcademicProgramResponse[];
  initialValues?: AcademicLevelResponse;
  defaultProgramId?: string;
  onSubmit: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}

export function AcademicLevelForm({
  mode,
  programs,
  initialValues,
  defaultProgramId,
  onSubmit,
  onCancel,
}: AcademicLevelFormProps): React.JSX.Element {
  const { t } = useTranslation("academics");
  const [academicProgramId, setAcademicProgramId] = useState(
    initialValues?.academicProgramId ?? defaultProgramId ?? "",
  );
  const [sequence, setSequence] = useState(
    initialValues?.sequence?.toString() ?? "",
  );
  const [name, setName] = useState(initialValues?.name ?? "");
  const [description, setDescription] = useState(initialValues?.description ?? "");
  const [status, setStatus] = useState<"active" | "archived">(
    initialValues?.status ?? "active",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const programOptions = useMemo(
    () => programs.map((p) => ({ value: p.id, label: p.name })),
    [programs],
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
      academicProgramId,
      sequence: parsedSequence,
      name,
      description: description.trim() === "" ? null : description.trim(),
      status,
    };
    const result = createAcademicLevelRequestSchema.safeParse(raw);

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
        label={t("fields.program")}
        value={academicProgramId}
        onChange={setAcademicProgramId}
        options={programOptions}
        required
        placeholder={t("form.selectProgram")}
        error={errors["academicProgramId"]}
      />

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
          placeholder={t("form.levelNameExample")}
        />
      </div>

      <AcademicTextField
        label={t("fields.description")}
        value={description}
        onChange={setDescription}
        error={errors["description"]}
        placeholder={t("form.optionalDescription")}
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
              ? t("actions.createLevel")
              : t("actions.saveChanges")}
        </button>
      </div>
    </form>
  );
}
