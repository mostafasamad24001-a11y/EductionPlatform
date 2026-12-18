import { useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  ALLOWED_MIME_TYPES,
  type CreateContentRequest,
} from "@education-template/shared";
import {
  contentFileValidationMessageKey,
  validateContentAttachmentFile,
} from "./content-file-validation";
import { useCreateContent } from "./use-content-management";
import { useManageOfferings } from "./use-content-management";
import { useContentGate } from "./content-gate";
import { ApiClientError } from "@/lib/api-client";
import {
  contentCreateFormSchema,
  type ContentCreateFormValues,
} from "./content-form-schema";
import {
  FormAlert,
  FormInput,
  FormSelect,
  FormTextarea,
  applySubmitError,
  useCanonicalForm,
  useDirtyNavigationGuard,
} from "@/lib/forms";

const ALLOWED_FIELDS = [
  "subjectOfferingId",
  "title",
  "description",
  "contentType",
  "externalUrl",
] as const;

export function ContentCreatePage() {
  const { t } = useTranslation("content");
  const [searchParams] = useSearchParams();
  const offeringId = searchParams.get("offering");
  const navigate = useNavigate();
  const gate = useContentGate();
  const contextKey = JSON.stringify([
    gate.applicationUserId,
    gate.institutionMembershipId,
    gate.institutionId,
    offeringId,
  ]);
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const previousContextRef = useRef(contextKey);
  const pickerContextRef = useRef<string | null>(null);
  const createMutation = useCreateContent();
  const offeringsQuery = useManageOfferings();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [creationUncertain, setCreationUncertain] = useState(false);

  const form = useCanonicalForm<ContentCreateFormValues, CreateContentRequest>({
    schema: contentCreateFormSchema,
    defaultValues: {
      subjectOfferingId: offeringId ?? "",
      title: "",
      description: "",
      contentType: "file",
      externalUrl: "",
    },
  });
  useEffect(() => {
    if (previousContextRef.current === contextKey) return;
    previousContextRef.current = contextKey;
    pickerContextRef.current = null;
    setSelectedFile(null);
    setFileError(null);
    setCreationUncertain(false);
    form.reset({
      subjectOfferingId: "",
      title: "",
      description: "",
      contentType: "file",
      externalUrl: "",
    });
  }, [contextKey, form]);
  useDirtyNavigationGuard(form.formState.isDirty || Boolean(selectedFile));
  const busy = form.formState.isSubmitting || createMutation.isPending;
  const contentType = form.watch("contentType");

  return (
    <div className="campus-page campus-form-shell mx-auto max-w-xl">
      <div>
        <Link to="/content/manage" className="text-sm text-blue-700">
          <span aria-hidden="true" className="directional-arrow">←</span>{" "}{t("management.backToManage")}
        </Link>
        <h1>{t("management.createTitle")}</h1>
      </div>

      <form
        noValidate
        className="campus-form-surface space-y-4"
        onSubmit={form.handleSubmit(async (value) => {
          setFileError(null);
          if (value.contentType === "file") {
            if (!selectedFile) {
              setFileError(t("management.fileRequired"));
              return;
            }
            const issue = validateContentAttachmentFile(selectedFile);
            if (issue) {
              setFileError(t(contentFileValidationMessageKey(issue)));
              return;
            }
          }
            const requestContext = contextRef.current;
          try {
            const data = await createMutation.mutateAsync(value);
              if (contextRef.current !== requestContext) return;
            if (value.contentType === "url") {
              await navigate("/content/manage");
            } else {
              await navigate(`/content/manage/${data.id}`, {
                state: { pendingAttachmentFile: selectedFile },
              });
            }
          } catch (error) {
              if (contextRef.current !== requestContext) return;
            applySubmitError(form, error, ALLOWED_FIELDS);
            if (
              value.contentType === "file" &&
              !(
                error instanceof ApiClientError &&
                error.status >= 400 &&
                error.status < 500 &&
                error.status !== 408
              )
            ) {
              setCreationUncertain(true);
            }
          }
        })}
      >
        <FormAlert form={form} />

        {!offeringId ? (
          <FormSelect
            form={form}
            name="subjectOfferingId"
            label={t("management.subjectOffering")}
            required
            disabled={busy || creationUncertain}
          >
            <option value="">{t("management.selectOffering")}</option>
            {offeringsQuery.data?.offerings.map((offering) => (
              <option key={offering.subjectOfferingId} value={offering.subjectOfferingId}>
                {offering.subjectName} — {offering.termName}
              </option>
            ))}
          </FormSelect>
        ) : null}

        <FormSelect
          form={form}
          name="contentType"
          label={t("management.contentType")}
          disabled={busy || creationUncertain}
        >
          <option value="file">{t("management.fileUpload")}</option>
          <option value="url">{t("management.externalUrlType")}</option>
        </FormSelect>

        <FormInput
          form={form}
          name="title"
          label={t("fields.title")}
          required
          disabled={busy || creationUncertain}
        />

        <FormTextarea
          form={form}
          name="description"
          label={t("fields.descriptionOptional")}
          rows={3}
          maxLength={2000}
          disabled={busy || creationUncertain}
        />

        {contentType === "url" ? (
          <FormInput
            form={form}
            name="externalUrl"
            label={t("management.externalUrlType")}
            type="url"
            required
            placeholder={t("management.externalUrlPlaceholder")}
            disabled={busy || creationUncertain}
          />
        ) : null}

        {contentType === "file" ? (
          <div className="space-y-2">
            <label htmlFor="content-attachment" className="block text-sm font-medium">
              {t("management.chooseFile")}
            </label>
            <input
              id="content-attachment"
              type="file"
              accept={ALLOWED_MIME_TYPES.join(",")}
              disabled={busy || creationUncertain}
              onClick={() => {
                pickerContextRef.current = contextRef.current;
              }}
              onChange={(event) => {
                const pickerContext = pickerContextRef.current;
                pickerContextRef.current = null;
                const file = event.currentTarget.files?.[0] ?? null;
                event.currentTarget.value = "";
                if (
                  !pickerContext ||
                  pickerContext !== contextRef.current
                ) {
                  return;
                }
                setFileError(null);
                setSelectedFile(file);
              }}
              className="block w-full rounded border p-2"
            />
            {selectedFile ? (
              <p className="text-sm text-gray-600">
                <bdi dir="auto">{selectedFile.name}</bdi>
              </p>
            ) : null}
            {fileError ? (
              <p role="alert" className="text-sm text-red-700">{fileError}</p>
            ) : null}
            <p className="text-xs text-gray-500">
              {t("management.fileSizeLimit")}
            </p>
          </div>
        ) : null}

        {creationUncertain ? (
          <p role="alert" className="text-sm text-amber-800">
            {t("management.creationStatusUnknown")}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy || creationUncertain}
          className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {busy
            ? t("management.creating")
            : contentType === "file"
              ? t("management.createAndContinueUpload")
              : t("management.create")}
        </button>
      </form>
    </div>
  );
}
