import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/lib/api-client";
import { userFacingErrorMessage } from "@/lib/user-facing-error";
import { useToast } from "@/app/toast-system";
import {
  FieldHint,
  FormAlert,
  FormCheckbox,
  FormInput,
  FormSelect,
  FormTextarea,
  applySubmitError,
  useCanonicalForm,
  useDirtyNavigationGuard,
} from "@/lib/forms";
import type {
  InstitutionConfigResponse,
  UpdateInstitutionConfigRequest,
} from "@education-template/shared";
import { useAcademicYears } from "@/features/academics";
import {
  useInstitutionConfig,
  useRemoveBrandLogo,
  useReplaceBrandLogo,
  useUpdateInstitutionConfig,
} from "./use-institution-config";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { resolveBrandAssetUrl } from "./brand-assets";
import {
  institutionConfigFormSchema,
  institutionConfigFormValues,
  type InstitutionConfigFormValues,
  type InstitutionConfigFormOutput,
} from "./institution-config-form-schema";

const ALLOWED_FIELDS = [
  "summary",
  "defaultAcademicYearId",
  "timezone",
  "defaultLocale",
  "supportedLocales",
  "weekStartDay",
  "primaryColor",
  "secondaryColor",
  "enabledFeatures",
  "supportEmail",
  "supportUrl",
] as const;

const WEEK_START_KEYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

const SETTINGS_SECTIONS = [
  ["general", "sectionGeneral"],
  ["academic", "sectionAcademic"],
  ["localization", "sectionLocalization"],
  ["branding", "sectionBranding"],
  ["features", "sectionFeatures"],
  ["communication", "sectionCommunication"],
] as const;

/**
 * Institution Settings — lazy route target.
 *
 * The page owns ONLY the query lifecycle; the editor owns the form. No
 * localStorage drafts, no ad-hoc query keys, no ad-hoc lazy loading: keys come
 * from `institutionConfigKeys`, the mutation invalidates only this tenant's
 * key, and 409 responses never discard the user's edits — the conflict banner
 * offers an explicit "reload latest" action instead.
 */
export function InstitutionSettingsPage(): React.JSX.Element {
  const { t } = useTranslation("settings");
  const { isAuthenticated, supabaseUser } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { selectedInstitution } = useInstitution();
  const configQuery = useInstitutionConfig();

  if (configQuery.isPending) {
    return (
      <div className="mx-auto max-w-3xl">
        <p role="status" className="text-sm text-gray-500">
          {t("loading")}
        </p>
      </div>
    );
  }

  if (configQuery.isError) {
    return (
      <div className="mx-auto max-w-3xl">
        <div
          role="alert"
          className="rounded-md bg-red-50 p-4 text-sm text-red-700"
        >
          <p>{t("loadError")}</p>
          <button
            type="button"
            onClick={() => void configQuery.refetch()}
            className="mt-2 rounded-md border border-red-300 bg-white px-3 py-1 text-red-700"
          >
            {t("retry")}
          </button>
        </div>
      </div>
    );
  }

  const config = configQuery.data;
  if (!config) {
    return <div className="mx-auto max-w-3xl" />;
  }

  return (
      <div className="campus-page batch3-page batch3-settings mx-auto max-w-3xl space-y-6">
        <div className="batch3-settings-heading">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="mt-1 text-sm text-gray-600">{t("description")}</p>
      </div>
      <nav className="gov-settings-nav" aria-label={t("governance.settingsSections")}>
        {SETTINGS_SECTIONS.map(([id, label]) => (
          <a key={id} href={`#settings-${id}`}>{t(label)}</a>
        ))}
      </nav>

      <InstitutionConfigEditor
        key={JSON.stringify([
          supabaseUser?.id ?? null,
          applicationUser?.id ?? null,
          selectedInstitution?.membershipId ?? null,
          config.institutionId,
        ])}
        contextKey={JSON.stringify([
          supabaseUser?.id ?? null,
          applicationUser?.id ?? null,
          selectedInstitution?.membershipId ?? null,
          config.institutionId,
        ])}
        config={config}
        onRefresh={configQuery.refetch}
      />
    </div>
  );
}

interface EditorProps {
  contextKey: string;
  config: InstitutionConfigResponse;
  onRefresh: () => Promise<unknown>;
}

function InstitutionConfigEditor({
  contextKey,
  config,
  onRefresh,
}: EditorProps): React.JSX.Element {
  const { t } = useTranslation("settings");
  const mountedRef = useRef(false);
  const pickerContextRef = useRef(JSON.stringify([contextKey, config.version]));
  const updateMutation = useUpdateInstitutionConfig();
  const { t: tCommon } = useTranslation("common");
  const { showToast } = useToast();
  const yearsQuery = useAcademicYears();
  const form = useCanonicalForm<
    InstitutionConfigFormValues,
    InstitutionConfigFormOutput
  >({
    schema: institutionConfigFormSchema,
    defaultValues: institutionConfigFormValues(config),
  });
  useDirtyNavigationGuard(form.formState.isDirty);
  const [conflict, setConflict] = useState(false);
  const replaceLogo = useReplaceBrandLogo();
  const removeLogo = useRemoveBrandLogo();
  const [selectedLogoFile, setSelectedLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const previousVersionRef = useRef(config.version);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (previousVersionRef.current === config.version) return;
    previousVersionRef.current = config.version;
    form.reset(institutionConfigFormValues(config));
    form.clearErrors();
    setSelectedLogoFile(null);
    setLogoError(null);
    setConflict(false);
  }, [config, form]);

  // Blob preview lifecycle: always release the previous URL when the
  // selection changes, and on unmount.
  useEffect(() => {
    if (!selectedLogoFile) {
      setLogoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedLogoFile);
    setLogoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedLogoFile]);

  const busy =
    form.formState.isSubmitting ||
    updateMutation.isPending ||
    replaceLogo.isPending ||
    removeLogo.isPending;

  const handleLogoFilePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const pickerContext = pickerContextRef.current;
    const activePickerContext = JSON.stringify([contextKey, config.version]);
    pickerContextRef.current = activePickerContext;
    if (!mountedRef.current || pickerContext !== activePickerContext) {
      event.currentTarget.value = "";
      return;
    }
    const file = event.target.files?.[0] ?? null;
    event.currentTarget.value = "";
    if (
      file &&
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      setSelectedLogoFile(null);
      setLogoError(t("logoBadFiletype"));
      event.target.value = "";
      return;
    }
    if (file && file.size > 2 * 1024 * 1024) {
      setSelectedLogoFile(null);
      setLogoError(t("logoTooLarge"));
      event.target.value = "";
      return;
    }
    setLogoError(null);
    setSelectedLogoFile(file);
  };

  const handleLogoUpload = async (): Promise<void> => {
    if (!selectedLogoFile) return;
    try {
      await replaceLogo.mutateAsync({
        file: selectedLogoFile,
        expectedVersion: config.version,
      });
      if (!mountedRef.current) return;
      setSelectedLogoFile(null);
      setLogoError(null);
      setConflict(false);
      showToast({
        tone: "success",
        message: tCommon("toast.saved"),
        dedupeKey: "institution-logo-updated",
      });
    } catch (error) {
      if (!mountedRef.current) return;
      if (error instanceof ApiClientError && error.status === 409) {
        setConflict(true);
      }
      setLogoError(
        error instanceof ApiClientError || error instanceof TypeError
          ? userFacingErrorMessage(error)
          : t("logoUploadError"),
      );
    }
  };

  const handleLogoRemove = async (): Promise<void> => {
    try {
      await removeLogo.mutateAsync({ expectedVersion: config.version });
      if (!mountedRef.current) return;
      setSelectedLogoFile(null);
      setConflict(false);
      showToast({
        tone: "success",
        message: tCommon("toast.saved"),
        dedupeKey: "institution-logo-updated",
      });
    } catch (error) {
      if (!mountedRef.current) return;
      if (error instanceof ApiClientError && error.status === 409) {
        setConflict(true);
      }
      setLogoError(
        error instanceof ApiClientError || error instanceof TypeError
          ? userFacingErrorMessage(error)
          : t("logoRemoveError"),
      );
    }
  };

  const handleReload = async (): Promise<void> => {
    const refreshed = await onRefresh();
    if (!mountedRef.current) return;
    const fresh = (refreshed as { data?: InstitutionConfigResponse })?.data;
    if (fresh) {
      form.reset(institutionConfigFormValues(fresh));
      form.clearErrors();
      setConflict(false);
    }
  };

  return (
    <form
      noValidate
      className="batch3-settings-form space-y-6"
      onSubmit={form.handleSubmit(async (patch) => {
        try {
          const request: UpdateInstitutionConfigRequest = {
            ...patch,
            expectedVersion: config.version,
          };
          await updateMutation.mutateAsync(request);
          if (!mountedRef.current) return;
          setConflict(false);
          showToast({
            tone: "success",
            message: tCommon("toast.saved"),
            dedupeKey: "institution-settings-saved",
          });
        } catch (error) {
          if (!mountedRef.current) return;
          if (error instanceof ApiClientError && error.status === 409) {
            // Editing state is intentionally PRESERVED — the user gets an
            // explicit choice to reload rather than a silent wipe.
            setConflict(true);
          }
          applySubmitError(form, error, ALLOWED_FIELDS);
        }
      })}
    >
      <FormAlert form={form} />

      {conflict ? (
        <div
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800"
        >
          <p>{t("conflictBanner")}</p>
          <button
            type="button"
            onClick={() => void handleReload()}
            className="mt-2 rounded-md border border-amber-400 bg-white px-3 py-1 text-amber-800"
          >
            {t("reloadLatest")}
          </button>
        </div>
      ) : null}

      <section aria-labelledby="settings-general" className="batch3-settings-section space-y-3">
        <h2 id="settings-general" className="text-lg font-semibold">
          {t("sectionGeneral")}
        </h2>
        <FormTextarea
          form={form}
          name="summary"
          label={t("summary")}
          rows={3}
          maxLength={500}
          disabled={busy}
        />
        <FieldHint>{t("summaryHint")}</FieldHint>
      </section>

      <section aria-labelledby="settings-academic" className="batch3-settings-section space-y-3">
        <h2 id="settings-academic" className="text-lg font-semibold">
          {t("sectionAcademic")}
        </h2>
        <FormSelect
          form={form}
          name="defaultAcademicYearId"
          label={t("defaultAcademicYear")}
          disabled={busy || yearsQuery.isLoading}
        >
          <option value="">{t("none")}</option>
          {(yearsQuery.data?.academicYears ?? []).map((year) => (
            <option key={year.id} value={year.id}>
              {year.name}
            </option>
          ))}
        </FormSelect>
      </section>

      <section aria-labelledby="settings-localization" className="batch3-settings-section space-y-3">
        <h2 id="settings-localization" className="text-lg font-semibold">
          {t("sectionLocalization")}
        </h2>
        <FormInput
          form={form}
          name="timezone"
          label={t("timezone")}
          placeholder={t("timezonePlaceholder")}
          disabled={busy}
        />
        <FieldHint>{t("timezoneHint")}</FieldHint>

        <FormSelect
          form={form}
          name="defaultLocale"
          label={t("defaultLocale")}
          disabled={busy}
        >
          <option value="en">{t("localeEn")}</option>
          <option value="ar">{t("localeAr")}</option>
        </FormSelect>

        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-gray-700">
            {t("supportedLocales")}
          </legend>
          <FormCheckbox form={form} name="localeEn" label={t("localeEn")} disabled={busy} />
          <FormCheckbox form={form} name="localeAr" label={t("localeAr")} disabled={busy} />
        </fieldset>

        <FormSelect
          form={form}
          name="weekStartDay"
          label={t("weekStartDay")}
          disabled={busy}
        >
          {WEEK_START_KEYS.map((day, index) => (
            <option key={day} value={String(index)}>
              {t(`weekdays.${day}`)}
            </option>
          ))}
        </FormSelect>
      </section>

      <section aria-labelledby="settings-branding" className="batch3-settings-section space-y-3">
        <h2 id="settings-branding" className="text-lg font-semibold">
          {t("sectionBranding")}
        </h2>
        <FormInput
          form={form}
          name="primaryColor"
          label={t("primaryColor")}
          placeholder="#1a56db"
          disabled={busy}
        />
        <FormInput
          form={form}
          name="secondaryColor"
          label={t("secondaryColor")}
          placeholder="#0ea5e9"
          disabled={busy}
        />
        <FieldHint>{t("colorHint")}</FieldHint>

        <div className="space-y-3">
          <h3 className="text-sm font-medium text-gray-700">{t("brandLogo")}</h3>
          {config.branding.logo ? (
            <img
              src={resolveBrandAssetUrl(config.branding.logo.signedUrl)}
              alt=""
              className="h-16 w-16 rounded-sm object-cover"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          ) : (
            <p className="text-sm text-gray-500">{t("brandLogoNone")}</p>
          )}
          <div>
            <label
              htmlFor="institution-logo-file"
              className="block text-sm font-medium text-gray-700"
            >
              {t("brandLogoChoose")}
            </label>
            <input
              id="institution-logo-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onClick={() => {
                pickerContextRef.current = JSON.stringify([
                  contextKey,
                  config.version,
                ]);
              }}
              onChange={handleLogoFilePick}
              className="mt-1 block w-full min-w-0 max-w-full text-sm"
            />
            <FieldHint>{t("brandLogoHint")}</FieldHint>
          </div>
          {logoPreviewUrl && selectedLogoFile ? (
            <img
              src={logoPreviewUrl}
              alt={t("brandLogoPreviewAlt")}
              className="h-16 w-16 rounded-sm object-cover"
            />
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!selectedLogoFile || busy}
              onClick={() => void handleLogoUpload()}
              className="rounded-md border border-blue-600 bg-white px-3 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-50"
            >
              {busy ? t("saving") : t("brandLogoUpload")}
            </button>
            <button
              type="button"
              disabled={busy || !config.branding.logo}
              onClick={() => void handleLogoRemove()}
              className="rounded-md border border-red-600 bg-white px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              {busy ? t("saving") : t("brandLogoRemove")}
            </button>
          </div>
          {logoError ? (
            <p role="alert" className="text-sm text-red-600">
              {logoError}
            </p>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="settings-features" className="batch3-settings-section space-y-3">
        <h2 id="settings-features" className="text-lg font-semibold">
          {t("sectionFeatures")}
        </h2>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-gray-700">
            {t("enabledFeatures")}
          </legend>
          <FormCheckbox form={form} name="featureAnnouncements" label={t("featureAnnouncements")} disabled={busy} />
          <FormCheckbox form={form} name="featureReports" label={t("featureReports")} disabled={busy} />
          <FormCheckbox form={form} name="featureContent" label={t("featureContent")} disabled={busy} />
        </fieldset>
      </section>

      <section aria-labelledby="settings-communication" className="batch3-settings-section space-y-3">
        <h2 id="settings-communication" className="text-lg font-semibold">
          {t("sectionCommunication")}
        </h2>
        <FormInput
          form={form}
          name="supportEmail"
          label={t("supportEmail")}
          type="email"
          disabled={busy}
        />
        <FormInput
          form={form}
          name="supportUrl"
          label={t("supportUrl")}
          type="url"
          placeholder="https://"
          disabled={busy}
        />
      </section>

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
        >
          {busy ? t("saving") : t("save")}
        </button>
      </div>
    </form>
  );
}
