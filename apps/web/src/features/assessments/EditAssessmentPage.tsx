import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router";
import type { PatchAssessmentRequest } from "@education-template/shared";
import { useManagerAssessmentDetail, usePatchAssessment } from "./use-assessment-management";
import {
  editAssessmentFormSchema,
  type EditAssessmentFormValues,
} from "./assessment-form-schema";
import {
  FormAlert,
  FormCheckbox,
  FormInput,
  FormTextarea,
  applySubmitError,
  useCanonicalForm,
  useDirtyNavigationGuard,
} from "@/lib/forms";

const ALLOWED_FIELDS = [
  "title",
  "instructions",
  "timeLimitMinutes",
  "maxAttempts",
  "shuffleQuestions",
] as const;

const DEFAULT_VALUES: EditAssessmentFormValues = {
  title: "",
  instructions: "",
  timeLimitMinutes: "",
  maxAttempts: "1",
  shuffleQuestions: false,
};

export function EditAssessmentPage() {
  const { t } = useTranslation("assessments");
  const { assessmentId = "" } = useParams<{ assessmentId: string }>();
  const navigate = useNavigate();
  const detail = useManagerAssessmentDetail(assessmentId);
  const patchMutation = usePatchAssessment(assessmentId);
  const form = useCanonicalForm<EditAssessmentFormValues, PatchAssessmentRequest>({
    schema: editAssessmentFormSchema,
    defaultValues: DEFAULT_VALUES,
  });

  // Initialize (and re-initialize only when the entity changes) — refetches of
  // the same assessment must not wipe in-progress edits.
  const initializedFor = useRef<string | null>(null);
  useEffect(() => {
    const assessment = detail.data?.assessment;
    if (!assessment || initializedFor.current === assessmentId) return;
    initializedFor.current = assessmentId;
    form.reset({
      title: assessment.title,
      instructions: assessment.instructions ?? "",
      timeLimitMinutes: assessment.timeLimitMinutes?.toString() ?? "",
      maxAttempts: assessment.maxAttempts.toString(),
      shuffleQuestions: assessment.shuffleQuestions,
    });
  }, [detail.data, assessmentId, form]);

  useDirtyNavigationGuard(form.formState.isDirty);
  const busy = form.formState.isSubmitting || patchMutation.isPending;

  if (detail.isPending) return <p>{t("edit.loading")}</p>;
  if (detail.isError) return <p role="alert">{t("edit.loadError")}</p>;

  return (
    <div className="campus-page campus-form-shell mx-auto max-w-xl">
      <h1>{t("edit.title")}</h1>
      <form
        noValidate
        className="campus-form-surface space-y-4"
        onSubmit={form.handleSubmit(async (value) => {
          try {
            await patchMutation.mutateAsync(value);
            await navigate(`/assessments/manage/${assessmentId}`);
          } catch (error) {
            applySubmitError(form, error, ALLOWED_FIELDS);
          }
        })}
      >
        <FormAlert form={form} />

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
          {busy ? t("edit.saving") : t("edit.saveChanges")}
        </button>
      </form>
    </div>
  );
}
