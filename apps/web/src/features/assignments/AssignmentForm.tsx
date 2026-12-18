import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type {
  AssignmentOfferingSummary,
  CreateAssignmentRequest,
  ManagerAssignmentDetailResponse,
  PatchAssignmentRequest,
} from "@education-template/shared";
import { localInputParts } from "./assignment-time";
import {
  createAssignmentFormSchema,
  type AssignmentFormValues,
} from "./assignment-form-schema";
import {
  FormAlert,
  FormInput,
  FormSelect,
  FormTextarea,
  applySubmitError,
  useCanonicalForm,
  useDirtyNavigationGuard,
} from "@/lib/forms";

type Existing = ManagerAssignmentDetailResponse["assignment"];
interface Props {
  timezone: string;
  offerings?: AssignmentOfferingSummary[];
  existing?: Existing;
  pending?: boolean;
  onSubmit: (value: CreateAssignmentRequest | PatchAssignmentRequest) => Promise<void>;
}

const ALLOWED_FIELDS = [
  "subjectOfferingId",
  "title",
  "instructions",
  "opensDate",
  "dueDate",
  "closeDate",
] as const;

const DEADLINES = [
  { key: "opens", dateName: "opensDate", timeName: "opensTime" },
  { key: "due", dateName: "dueDate", timeName: "dueTime" },
  { key: "closes", dateName: "closeDate", timeName: "closeTime" },
] as const;

export function AssignmentForm({ timezone, offerings = [], existing, pending, onSubmit }: Props) {
  const { t } = useTranslation("assignments");
  const mode = existing ? "edit" : "create";
  const schema = useMemo(
    () => createAssignmentFormSchema(mode, timezone),
    [mode, timezone],
  );
  const defaultValues = useMemo<AssignmentFormValues>(() => {
    const opens = localInputParts(existing?.opensAt ?? null, timezone);
    const due = localInputParts(existing?.dueAt ?? null, timezone);
    const closes = localInputParts(existing?.closesAt ?? null, timezone);
    return {
      subjectOfferingId: existing?.subjectOffering.id ?? offerings[0]?.id ?? "",
      title: existing?.title ?? "",
      instructions: existing?.instructions ?? "",
      opensDate: opens.date,
      opensTime: opens.time,
      dueDate: due.date,
      dueTime: due.time,
      closeDate: closes.date,
      closeTime: closes.time,
    };
  }, [existing, offerings, timezone]);

  const form = useCanonicalForm<AssignmentFormValues, CreateAssignmentRequest | PatchAssignmentRequest>({
    schema,
    defaultValues,
  });
  useDirtyNavigationGuard(form.formState.isDirty);
  const busy = form.formState.isSubmitting || pending === true;

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit(async (value) => {
        try {
          await onSubmit(value);
        } catch (error) {
          applySubmitError(form, error, ALLOWED_FIELDS);
        }
      })}
    >
      <FormAlert form={form} className="text-sm text-red-600" />

      {!existing ? (
        <FormSelect
          form={form}
          name="subjectOfferingId"
           label={t("form.offering")}
          required
          disabled={busy}
          inputClassName="mt-1 w-full rounded border p-2"
        >
          <option value="">{t("form.selectOffering")}</option>
          {offerings.map((offering) => (
            <option key={offering.id} value={offering.id}>
              {offering.subject.name} · {offering.cohort.name} · {offering.term.name}
            </option>
          ))}
        </FormSelect>
      ) : null}

      <FormInput
        form={form}
        name="title"
         label={t("form.title")}
        required
        maxLength={200}
        disabled={busy}
        inputClassName="mt-1 w-full rounded border p-2"
      />

      <FormTextarea
        form={form}
        name="instructions"
         label={t("form.instructions")}
        maxLength={20_000}
        rows={8}
        disabled={busy}
        inputClassName="mt-1 w-full rounded border p-2"
      />

      <p className="text-sm text-gray-600">{t("form.deadlinesTimezone", { timezone })}</p>

      {DEADLINES.map((deadline) => (
        <fieldset
          key={deadline.key}
          disabled={busy || (deadline.dateName === "opensDate" && existing?.status === "published")}
          className="flex gap-2"
        >
          <legend className="w-full font-medium">{t(`form.${deadline.key}`)}</legend>
          <FormInput
            form={form}
            name={deadline.dateName}
            label={t("form.dateLabel", { deadline: t(`form.${deadline.key}`) })}
            labelHidden
            type="date"
            inputClassName="rounded border p-2"
          />
          <FormInput
            form={form}
            name={deadline.timeName}
            label={t("form.timeLabel", { deadline: t(`form.${deadline.key}`) })}
            labelHidden
            type="time"
            inputClassName="rounded border p-2"
          />
        </fieldset>
      ))}

      <button
        type="submit"
        disabled={busy}
        className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
      >
        {t("form.save")}
      </button>
    </form>
  );
}
