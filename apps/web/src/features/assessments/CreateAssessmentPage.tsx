import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { CreateAssessmentRequest } from "@education-template/shared";
import { useCreateAssessment } from "./use-assessment-management";
import {
  createAssessmentFormSchema,
  type CreateAssessmentFormValues,
} from "./assessment-form-schema";
import {
  FormAlert,
  FormCheckbox,
  FormInput,
  FormTextarea,
  applySubmitError,
  useCanonicalForm,
} from "@/lib/forms";

const ALLOWED_FIELDS = [
  "subjectOfferingId",
  "title",
  "instructions",
  "timeLimitMinutes",
  "maxAttempts",
  "shuffleQuestions",
] as const;

const DEFAULT_VALUES: CreateAssessmentFormValues = {
  subjectOfferingId: "",
  title: "",
  instructions: "",
  timeLimitMinutes: "",
  maxAttempts: "1",
  shuffleQuestions: false,
};

export function CreateAssessmentPage() {
  const { t } = useTranslation("assessments");
  const navigate = useNavigate();
  const createMutation = useCreateAssessment();
  const form = useCanonicalForm<CreateAssessmentFormValues, CreateAssessmentRequest>({
    schema: createAssessmentFormSchema,
    defaultValues: DEFAULT_VALUES,
  });
  const busy = form.formState.isSubmitting || createMutation.isPending;

  return (
    <div className="campus-page campus-form-shell mx-auto max-w-xl">
      <h1>{t("createAssessment.title")}</h1>
      <form
        noValidate
        className="campus-form-surface space-y-4"
        onSubmit={form.handleSubmit(async (value) => {
          try {
            const data = await createMutation.mutateAsync(value);
            await navigate(`/assessments/manage/${data.id}`);
          } catch (error) {
            applySubmitError(form, error, ALLOWED_FIELDS);
          }
        })}
      >
        <FormAlert form={form} />

        <FormInput
          form={form}
          name="subjectOfferingId"
          label={t("createAssessment.offeringId")}
          required
          disabled={busy}
        />

        <FormInput
          form={form}
          name="title"
          label={t("edit.titleField")}
          required
          maxLength={200}
          disabled={busy}
        />

        <FormTextarea
          form={form}
          name="instructions"
          label={t("edit.instructions")}
          rows={4}
          disabled={busy}
        />

        <div className="grid grid-cols-2 gap-4">
          <FormInput
            form={form}
            name="timeLimitMinutes"
            label={t("edit.timeLimit")}
            type="number"
            min={1}
            max={480}
            disabled={busy}
          />
          <FormInput
            form={form}
            name="maxAttempts"
            label={t("edit.maxAttempts")}
            type="number"
            min={1}
            max={10}
            disabled={busy}
          />
        </div>

        <FormCheckbox
          form={form}
          name="shuffleQuestions"
          label={t("edit.shuffleQuestions")}
          disabled={busy}
        />

        <button
          type="submit"
          disabled={busy}
          className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? t("createAssessment.creating") : t("createAssessment.create")}
        </button>
      </form>
    </div>
  );
}
