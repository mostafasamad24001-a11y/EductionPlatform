import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";

interface OneTimeInvitationPanelProps {
  token: string;
  onDismiss: () => void;
}

/**
 * Displays a one-time activation link after invitation creation/reissue.
 *
 * The raw token is held only in ephemeral component state.
 * After dismissal, it is removed and cannot be recovered.
 */
export function OneTimeInvitationPanel({
  token,
  onDismiss,
}: OneTimeInvitationPanelProps): React.JSX.Element {
  const { t } = useTranslation("auth");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const activationLink = `${window.location.origin}/activate#token=${token}`;

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(activationLink);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopyError(true);
      setCopied(false);
    }
  }, [activationLink]);

  return (
    <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <h3 className="text-sm font-medium text-yellow-800">
            {t("invitations.panel.created")}
          </h3>
          <p className="mt-1 text-xs text-yellow-700">
            {t("invitations.panel.oneTimeNotice")}
          </p>
          <div className="mt-3">
            <label
              htmlFor="activation-link"
              className="block text-xs font-medium text-gray-700"
            >
              {t("invitations.panel.activationLink")}
            </label>
            <input
              id="activation-link"
              type="text"
              dir="ltr"
              readOnly
              value={activationLink}
              className="mt-1 block w-full rounded border border-gray-300 bg-white px-3 py-2 font-mono text-xs text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              onClick={(e) => {
                (e.target as HTMLInputElement).select();
              }}
            />
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              {copied
                ? t("invitations.panel.copied")
                : t("invitations.panel.copyLink")}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              {t("invitations.panel.dismiss")}
            </button>
          </div>
          {copyError && (
            <p className="mt-2 text-xs text-red-600">
              {t("invitations.panel.copyFailed")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
