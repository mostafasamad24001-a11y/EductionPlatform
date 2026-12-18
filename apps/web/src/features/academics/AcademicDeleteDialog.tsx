import { useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

interface AcademicDeleteDialogProps {
  open: boolean;
  resourceName: string;
  pending: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Accessible delete confirmation dialog.
 *
 * - role="alertdialog" with aria-modal
 * - Focus enters dialog on open
 * - Focus returns to trigger on close
 * - Escape closes when not pending
 * - Backdrop closes when not pending
 * - While pending: prevents duplicate confirmation
 */
export function AcademicDeleteDialog({
  open,
  resourceName,
  pending,
  errorMessage,
  onConfirm,
  onCancel,
}: AcademicDeleteDialogProps): React.JSX.Element | null {
  const { t } = useTranslation("academics");
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const closeable = !pending;

  const handleCancel = useCallback(() => {
    if (closeable) onCancel();
  }, [closeable, onCancel]);

  useModalFocus(dialogRef, {
    active: open,
    initialFocusRef: cancelButtonRef,
    onEscape: handleCancel,
  });

  if (!open) return null;

  return (
    <div className="app-dialog-overlay-safe fixed inset-0 z-50 flex items-center justify-center bg-black/50" role="presentation">
      <button
        type="button"
        data-modal-backdrop
        aria-hidden="true"
        tabIndex={-1}
        onClick={handleCancel}
        className="absolute inset-0 border-0 bg-transparent p-0"
      />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-description"
        tabIndex={-1}
        className="app-dialog-surface mx-4 w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
      >
        <h2
          id="delete-dialog-title"
          className="text-lg font-semibold text-gray-900"
        >
          {t("delete.title", { resource: resourceName })}
        </h2>
        <p
          id="delete-dialog-description"
          className="mt-2 text-sm text-gray-600"
        >
          {t("delete.confirmation", { resource: resourceName })}
        </p>

        {errorMessage && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {errorMessage}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={handleCancel}
            disabled={pending}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
          >
            {t("actions.cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50"
          >
            {pending ? t("delete.deleting") : t("actions.delete")}
          </button>
        </div>
      </div>
    </div>
  );
}
