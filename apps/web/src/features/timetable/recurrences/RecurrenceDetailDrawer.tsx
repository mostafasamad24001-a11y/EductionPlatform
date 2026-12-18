import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useRecurrenceRule } from "./use-recurrence-rules";
import { formatCivilDate, formatCivilTime } from "@/features/localization/formatters";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

export function RecurrenceDetailDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, { onEscape: onClose });
  const query = useRecurrenceRule(id);
  const stateLabel = (state: string) => {
    switch (state) {
      case "normal": return t("recurrence.normal");
      case "cancelled": return t("recurrence.cancelled");
      case "rescheduled": return t("recurrence.rescheduled");
      case "modified": return t("recurrence.modified");
      case "deleted": return t("recurrence.deleted");
      case "untracked_missing": return t("recurrence.untrackedMissing");
      default: return t("status.unknown");
    }
  };
  return <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t("recurrence.history")} tabIndex={-1} className="app-dialog-overlay-safe-roomy fixed inset-0 z-50 bg-black/30 p-6"><div className="app-dialog-surface mx-auto max-h-full max-w-3xl overflow-auto rounded bg-white p-5">
    <div className="flex justify-between"><h2 className="text-lg font-semibold">{t("recurrence.history")}</h2><button type="button" onClick={onClose}>{t("recurrence.close")}</button></div>
    {query.isLoading ? <p>{t("recurrence.loading")}</p> : query.isError || !query.data ? <p role="alert">{t("recurrence.loadError")}</p> : <><dl className="my-4 text-sm"><dt>{t("recurrence.subject")}</dt><dd>{query.data.subject.name}</dd><dt>{t("recurrence.sessionType")}</dt><dd>{query.data.sessionType ? `${query.data.sessionType.name}${query.data.sessionType.status === "archived" ? ` ${t("recurrence.archivedSuffix")}` : ""}` : t("recurrence.unclassified")}</dd></dl><ul className="divide-y">{query.data.occurrences.map((item) => <li key={item.occurrenceDate} className="py-3"><strong>{formatCivilDate(item.occurrenceDate)}</strong><span className="ms-3">{stateLabel(item.state)}</span>{item.currentDate ? <span className="ms-3 text-gray-600">{t("recurrence.current", { date: formatCivilDate(item.currentDate), start: formatCivilTime(item.currentStartTime), end: formatCivilTime(item.currentEndTime) })}</span> : null}</li>)}</ul></>}
  </div></div>;
}
