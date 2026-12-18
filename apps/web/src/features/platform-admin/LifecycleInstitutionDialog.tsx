import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { PlatformInstitutionItem } from "@education-template/shared";
import { useInstitutionLifecycle } from "./use-institution-lifecycle";
import { platformAdminErrorMessage } from "./platform-admin-errors";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

export type LifecycleDialogAction = "suspend" | "reactivate" | "archive";

const TITLE_KEYS = {
  suspend: "lifecycle.suspend.title",
  reactivate: "lifecycle.reactivate.title",
  archive: "lifecycle.archive.title",
} as const;

const DESCRIPTION_KEYS = {
  suspend: "lifecycle.suspend.description",
  reactivate: "lifecycle.reactivate.description",
  archive: "lifecycle.archive.description",
} as const;

interface LifecycleInstitutionDialogProps {
  institution: PlatformInstitutionItem;
  action: LifecycleDialogAction;
  onClose: () => void;
  onCompleted?: () => void;
}

/**
 * Institution lifecycle confirmation dialog (Phase 3 — Prompt 3).
 *
 * A reason is required for every transition (server-enforced, 1–500 chars).
 * Archive carries an explicit terminal-state warning; suspend and reactivate
 * render their own titles and descriptions. Invalid transitions and
 * not-found institutions surface as localized error text via the shared
 * error envelope — the dialog never shows raw server messages.
 */
export function LifecycleInstitutionDialog({
  institution,
  action,
  onClose,
  onCompleted,
}: LifecycleInstitutionDialogProps): React.JSX.Element {
  const { t } = useTranslation("platform-admin");
  const lifecycle = useInstitutionLifecycle();
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, {
    initialFocusRef: reasonRef,
    onEscape: onClose,
  });

  const isArchive = action === "archive";
  const titleKey = TITLE_KEYS[action];
  const descriptionKey = DESCRIPTION_KEYS[action];

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length === 0) {
      setLocalError(t("lifecycle.reasonRequired"));
      return;
    }
    if (trimmed.length > 500) {
      setLocalError(t("lifecycle.reasonTooLong"));
      return;
    }
    setLocalError(null);
    try {
      await lifecycle.mutateAsync({
        institutionId: institution.id,
        action,
        reason: trimmed,
      });
      onCompleted?.();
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
        aria-labelledby="lifecycle-dialog-title"
        tabIndex={-1}
        className="app-dialog-surface w-full max-w-md rounded-md bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2
            id="lifecycle-dialog-title"
            className="text-lg font-semibold text-gray-900"
          >
            {t(titleKey)}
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

        <p className="text-sm text-gray-600">{t(descriptionKey)}</p>

        <dl className="mt-4 space-y-2 text-sm">
          <div>
            <dt className="font-semibold text-gray-600">
              {t("lifecycle.target")}
            </dt>
            <dd className="break-all text-gray-900">{institution.name}</dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("lifecycle.currentStatus")}
            </dt>
            <dd className="break-all text-gray-900">
              {t(`lifecycle.status.${institution.status}`)}
            </dd>
          </div>
        </dl>

        {isArchive && (
          <p
            data-testid="lifecycle-archive-warning"
            className="mt-3 text-sm text-amber-700"
          >
            {t("lifecycle.archive.warning")}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="lifecycle-reason"
              className="block text-sm font-medium text-gray-700"
            >
              {t("lifecycle.reason")}
            </label>
            <textarea
              id="lifecycle-reason"
              ref={reasonRef}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t("lifecycle.reasonPlaceholder")}
              aria-label={t("lifecycle.reason")}
              rows={3}
              maxLength={500}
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
              {t("lifecycle.cancel")}
            </button>
            <button
              type="submit"
              disabled={lifecycle.isPending}
              className={`rounded-md px-4 py-2 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 disabled:opacity-50 ${
                isArchive
                  ? "bg-red-600 hover:bg-red-700 focus-visible:outline-red-600"
                  : "bg-blue-600 hover:bg-blue-700 focus-visible:outline-blue-600"
              }`}
            >
              {lifecycle.isPending
                ? t("lifecycle.pending")
                : t(`lifecycle.${action}.confirm`)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
