import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreateInstitution } from "./use-create-institution";
import { platformAdminErrorMessage } from "./platform-admin-errors";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

interface CreateInstitutionDialogProps {
  onClose: () => void;
  onCreated?: () => void;
}

/**
 * Create institution dialog (Phase 3 — Prompt 3).
 *
 * Collects name, slug, default language and timezone. Client-side checks
 * mirror the shared Zod schema (name 3–255, slug lowercase alphanumeric
 * with single hyphens); existence, uniqueness and timezone validity stay
 * server-enforced.
 */
export function CreateInstitutionDialog({
  onClose,
  onCreated,
}: CreateInstitutionDialogProps): React.JSX.Element {
  const { t } = useTranslation("platform-admin");
  const create = useCreateInstitution();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [defaultLanguage, setDefaultLanguage] = useState<"en" | "ar">("en");
  const [timezone, setTimezone] = useState("UTC");
  const [localError, setLocalError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, {
    initialFocusRef: nameRef,
    onEscape: onClose,
  });

  function validate(): string | null {
    const trimmedName = name.trim();
    const trimmedSlug = slug.trim();
    if (trimmedName.length < 3) return t("create.nameTooShort");
    if (trimmedName.length > 255) return t("create.nameTooLong");
    if (trimmedSlug.length < 3 || trimmedSlug.length > 63) {
      return t("create.slugInvalid");
    }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(trimmedSlug)) {
      return t("create.slugInvalid");
    }
    if (timezone.trim().length === 0) return t("create.timezoneRequired");
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setLocalError(validationError);
      return;
    }
    setLocalError(null);
    try {
      await create.mutateAsync({
        name: name.trim(),
        slug: slug.trim(),
        defaultLanguage,
        timezone: timezone.trim(),
      });
      setName("");
      setSlug("");
      onCreated?.();
      onClose();
    } catch (error) {
      setLocalError(platformAdminErrorMessage(t, error));
    }
  }

  return (
    <div className="app-dialog-overlay-safe fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-institution-title"
        tabIndex={-1}
        className="app-dialog-surface w-full max-w-md rounded-md bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2
            id="create-institution-title"
            className="text-lg font-semibold text-gray-900"
          >
            {t("create.title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {t("close")}
          </button>
        </div>

        <p className="text-sm text-gray-600">{t("create.description")}</p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="create-institution-name"
              className="block text-sm font-medium text-gray-700"
            >
              {t("create.name")}
            </label>
            <input
              id="create-institution-name"
              dir="auto"
              ref={nameRef}
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("create.namePlaceholder")}
              aria-label={t("create.name")}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="create-institution-slug"
              className="block text-sm font-medium text-gray-700"
            >
              {t("create.slug")}
            </label>
            <input
              id="create-institution-slug"
              dir="ltr"
              type="text"
              value={slug}
              onChange={(event) => setSlug(event.target.value.toLowerCase())}
              placeholder={t("create.slugPlaceholder")}
              aria-label={t("create.slug")}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="create-institution-language"
              className="block text-sm font-medium text-gray-700"
            >
              {t("create.defaultLanguage")}
            </label>
            <select
              id="create-institution-language"
              value={defaultLanguage}
              onChange={(event) =>
                setDefaultLanguage(event.target.value === "ar" ? "ar" : "en")
              }
              aria-label={t("create.defaultLanguage")}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <option value="en">{t("create.languageEn")}</option>
              <option value="ar">{t("create.languageAr")}</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="create-institution-timezone"
              className="block text-sm font-medium text-gray-700"
            >
              {t("create.timezone")}
            </label>
            <input
              id="create-institution-timezone"
              dir="ltr"
              type="text"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              placeholder={t("create.timezonePlaceholder")}
              aria-label={t("create.timezone")}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>

          {localError && (
            <p role="alert" className="text-sm text-red-700">
              {localError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {t("create.cancel")}
            </button>
            <button
              type="submit"
              disabled={create.isPending}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {create.isPending ? t("create.pending") : t("create.submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
