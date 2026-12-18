import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useGrantPlatformAdministrator } from "./use-grant-platform-administrator";
import { platformAdminErrorMessage } from "./platform-admin-errors";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface GrantAdministratorDialogProps {
  onClose: () => void;
  /** `created` distinguishes grant (201) from regrant (200). */
  onGranted?: (created: boolean) => void;
}

/**
 * Grant / regrant dialog (plan §23.1).
 *
 * V1 minimal target UX: paste an application user UUID. Client-side UUID
 * validation only — existence and active status stay server-enforced, and
 * there is deliberately no user-directory picker in V1 (out of scope).
 */
export function GrantAdministratorDialog({
  onClose,
  onGranted,
}: GrantAdministratorDialogProps): React.JSX.Element {
  const { t } = useTranslation("platform-admin");
  const grant = useGrantPlatformAdministrator();
  const [value, setValue] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, {
    initialFocusRef: inputRef,
    onEscape: onClose,
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = value.trim();
    if (!UUID_PATTERN.test(trimmed)) {
      setLocalError(t("grant.invalidUuid"));
      return;
    }
    setLocalError(null);
    try {
      const result = await grant.mutateAsync({ applicationUserId: trimmed });
      setValue("");
      onGranted?.(result.created);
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
        aria-labelledby="grant-administrator-title"
        tabIndex={-1}
        className="app-dialog-surface w-full max-w-md rounded-md bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2
            id="grant-administrator-title"
            className="text-lg font-semibold text-gray-900"
          >
            {t("grant.title")}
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

        <p className="text-sm text-gray-600">{t("grant.description")}</p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="grant-administrator-user-id"
              className="block text-sm font-medium text-gray-700"
            >
              {t("grant.userId")}
            </label>
            <input
              id="grant-administrator-user-id"
              dir="ltr"
              ref={inputRef}
              type="text"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={t("grant.userIdPlaceholder")}
              aria-label={t("grant.userId")}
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
              {t("grant.cancel")}
            </button>
            <button
              type="submit"
              disabled={grant.isPending}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {grant.isPending ? t("grant.pending") : t("grant.submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
