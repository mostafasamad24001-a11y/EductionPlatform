import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { PlatformAdministratorItem } from "@education-template/shared";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useRevokePlatformAdministrator } from "./use-revoke-platform-administrator";
import { platformAdminErrorMessage } from "./platform-admin-errors";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

interface RevokeAdministratorDialogProps {
  administrator: PlatformAdministratorItem;
  onClose: () => void;
  onRevoked?: () => void;
}

/**
 * Revoke confirmation dialog (plan §23).
 *
 * The row action is already disabled for the caller's own row, so this
 * dialog surfaces the warning for self-targets instead of silently
 * blocking the form. Self-revoke and last-active revokes remain
 * server-authoritative (§8) — every refusal renders localized copy.
 */
export function RevokeAdministratorDialog({
  administrator,
  onClose,
  onRevoked,
}: RevokeAdministratorDialogProps): React.JSX.Element {
  const { t } = useTranslation("platform-admin");
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, { onEscape: onClose });
  const revoke = useRevokePlatformAdministrator();
  const [localError, setLocalError] = useState<string | null>(null);
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const isSelf = applicationUser?.id === administrator.applicationUserId;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setLocalError(null);
    try {
      await revoke.mutateAsync({
        platformAdministratorId: administrator.id,
      });
      onRevoked?.();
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
        aria-labelledby="revoke-administrator-title"
        tabIndex={-1}
        className="app-dialog-surface w-full max-w-md rounded-md bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2
            id="revoke-administrator-title"
            className="text-lg font-semibold text-gray-900"
          >
            {t("revoke.title")}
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

        <p className="text-sm text-gray-600">{t("revoke.description")}</p>

        <dl className="mt-4 space-y-2 text-sm">
          <div>
            <dt className="font-semibold text-gray-600">{t("revoke.target")}</dt>
            <dd className="break-all text-gray-900">
              <bdi dir="ltr">{administrator.user.email}</bdi>
            </dd>
          </div>
        </dl>

        {isSelf && (
          <p data-testid="revoke-self-warning" className="mt-3 text-sm text-amber-700">
            {t("revoke.selfWarning")}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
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
              {t("revoke.cancel")}
            </button>
            <button
              type="submit"
              disabled={revoke.isPending}
              className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600 disabled:opacity-50"
            >
              {revoke.isPending ? t("revoke.pending") : t("revoke.confirm")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
