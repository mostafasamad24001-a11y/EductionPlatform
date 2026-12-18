import { useTranslation } from "react-i18next";
import { formatNumber } from "@/features/localization/formatters";

export function RecurrenceGenerateConfirmDialog({ count, pending, onConfirm, onCancel }: { count: number; pending: boolean; onConfirm: () => void; onCancel: () => void }): React.JSX.Element {
  const { t } = useTranslation("timetable");
  return <div role="group" aria-label={t("confirm.generateTitle")} className="rounded-md border border-blue-200 bg-blue-50 p-3">
    <p className="text-sm text-gray-800">{t("confirm.generateMessage", { count: formatNumber(count) })}</p>
    <div className="mt-3 flex justify-end gap-2"><button type="button" disabled={pending} onClick={onCancel} className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm">{t("actions.back")}</button><button type="button" disabled={pending} aria-busy={pending} onClick={onConfirm} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white">{pending ? t("actions.generating") : t("actions.generate")}</button></div>
  </div>;
}
