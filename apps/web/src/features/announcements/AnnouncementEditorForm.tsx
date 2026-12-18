import { useState } from "react";
import { useTranslation } from "react-i18next";

type AnnouncementVisibility = "all" | "students" | "teachers" | "parents";

interface AnnouncementEditorFormProps {
  initialTitle?: string;
  initialBody?: string;
  initialVisibility?: AnnouncementVisibility;
  onSubmit: (title: string, body: string, visibility: AnnouncementVisibility) => void;
  onCancel: () => void;
  isPending: boolean;
  submitLabel: string;
  /** Form-level message from a failed mutation (resolveSubmitError). */
  serverError?: string | null;
  /** Field-level messages from a failed mutation (VALIDATION_ERROR details). */
  serverFieldErrors?: Readonly<Record<string, string>>;
}

export function AnnouncementEditorForm({
  initialTitle = "",
  initialBody = "",
  initialVisibility = "all",
  onSubmit,
  onCancel,
  isPending,
  submitLabel,
  serverError = null,
  serverFieldErrors,
}: AnnouncementEditorFormProps) {
  const { t } = useTranslation("announcements");
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [visibility, setVisibility] = useState<AnnouncementVisibility>(initialVisibility);
  const [errors, setErrors] = useState<{ title?: string; body?: string }>({});

  const validate = (): boolean => {
    const next: { title?: string; body?: string } = {};
    if (!title.trim()) next.title = t("validation.titleRequired");
    else if (title.length > 200) next.title = t("validation.titleTooLong");
    if (!body.trim()) next.body = t("validation.bodyRequired");
    else if (body.length > 10000) next.body = t("validation.bodyTooLong");
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) onSubmit(title.trim(), body.trim(), visibility);
  };

  const titleError = errors.title ?? serverFieldErrors?.title;
  const bodyError = errors.body ?? serverFieldErrors?.body;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="announcement-visibility" className="block text-sm font-medium text-gray-700">
          {t("editor.audienceLabel")}
        </label>
        <select
          id="announcement-visibility"
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as AnnouncementVisibility)}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          {(["all", "students", "teachers", "parents"] as const).map((audience) => (
            <option key={audience} value={audience}>{t(`audience.${audience}`)}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="announcement-title" className="block text-sm font-medium text-gray-700">
          {t("create.title")}
        </label>
        <input
          id="announcement-title"
          dir="auto"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          aria-invalid={Boolean(titleError) || undefined}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        {titleError && <p className="mt-1 text-sm text-red-600" role="alert">{titleError}</p>}
      </div>
      <div>
        <label htmlFor="announcement-body" className="block text-sm font-medium text-gray-700">
          {t("detail.title")}
        </label>
        <textarea
          id="announcement-body"
          dir="auto"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={10}
          maxLength={10000}
          aria-invalid={Boolean(bodyError) || undefined}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        {bodyError && <p className="mt-1 text-sm text-red-600" role="alert">{bodyError}</p>}
      </div>
      {serverError && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">{serverError}</p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
        >
          {isPending ? "..." : submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-300"
        >
          {t("create.cancel")}
        </button>
      </div>
    </form>
  );
}
