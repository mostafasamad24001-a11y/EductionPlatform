import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

/**
 * Lightweight confirmation dialog for destructive / status-changing session
 * actions (Cancel, Reactivate, Delete). Accessible: role="dialog",
 * aria-modal, Esc closes, focus moves in on open.
 */
export function SessionActionConfirmDialog({
  title,
  message,
  confirmLabel,
  destructive,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(panelRef, { onEscape: onCancel });

  return (
    <div className="app-dialog-overlay-safe fixed inset-0 z-[60] flex items-center justify-center" role="presentation">
      <button
        type="button"
        data-modal-backdrop
        className="absolute inset-0 border-0 bg-black bg-opacity-40 p-0"
        aria-hidden="true"
        tabIndex={-1}
        disabled={busy}
        onClick={busy ? undefined : onCancel}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="app-dialog-surface relative w-full max-w-sm rounded-lg bg-white p-5 shadow-xl focus:outline-none"
      >
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        <p className="mt-2 text-sm text-gray-600">{message}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {t("actions.keepSession")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-md px-3 py-1.5 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
              destructive
                ? "bg-red-600 hover:bg-red-700"
                : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {busy ? t("actions.working") : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
