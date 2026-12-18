import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";
import { ScheduledSessionForm } from "./ScheduledSessionForm";
import { RecurrenceSessionForm } from "./RecurrenceSessionForm";

/**
 * Drawer wrapper for the CREATE scheduled-session form (opened from the
 * timetable header's New Session action when the caller can manage).
 * Accessible dialog with focus management + Esc close.
 */
export function ScheduledSessionFormDrawer({
  anchorDate,
  onClose,
  onSaved,
}: {
  anchorDate: string;
  onClose: () => void;
  onSaved: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const panelRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"single" | "recurring">("single");
  useModalFocus(panelRef, { onEscape: onClose });

  return (
    <div className="app-dialog-edge-overlay fixed inset-0 z-50 flex justify-end" role="presentation">
      <button
        type="button"
        data-modal-backdrop
        className="absolute inset-0 bg-black bg-opacity-40"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
         aria-label={t("header.newSession")}
        tabIndex={-1}
        className="app-dialog-edge-surface relative flex h-full w-full max-w-lg flex-col bg-white shadow-xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 className="text-base font-semibold text-gray-900">
            {t("sessionDrawer.title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("sessionDrawer.close")}
            className="rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            ×
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <fieldset className="mb-4">
            <legend className="sr-only">{t("sessionDrawer.modeLegend")}</legend>
            <div className="flex gap-4 border-b border-gray-200 pb-3">
              <label className="text-sm"><input type="radio" checked={mode === "single"} onChange={() => setMode("single")} /> {t("sessionDrawer.singleMode")}</label>
              <label className="text-sm"><input type="radio" checked={mode === "recurring"} onChange={() => setMode("recurring")} /> {t("sessionDrawer.recurringMode")}</label>
            </div>
          </fieldset>
          {mode === "single" ? (
            <ScheduledSessionForm mode="create" anchorDate={anchorDate} onClose={onClose} onSaved={onSaved} />
          ) : (
            <RecurrenceSessionForm anchorDate={anchorDate} onClose={onClose} onSaved={onSaved} />
          )}
        </div>
      </div>
    </div>
  );
}
