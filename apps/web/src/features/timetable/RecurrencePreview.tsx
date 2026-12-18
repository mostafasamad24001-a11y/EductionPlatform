import type { RecurrencePreviewResponse } from "@education-template/shared";
import { useTranslation } from "react-i18next";
import { formatCivilDate, formatNumber } from "@/features/localization/formatters";

export function RecurrencePreview({ preview }: { preview: RecurrencePreviewResponse }): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const conflictLabel = (conflict: RecurrencePreviewResponse["occurrences"][number]["conflicts"][number]) => {
    switch (conflict) {
      case "duplicate": return t("recurrencePreview.duplicate");
      case "cohort": return t("recurrencePreview.cohortConflict");
      case "teacher": return t("recurrencePreview.teacherConflict");
      case "room": return t("recurrencePreview.roomConflict");
    }
  };
  return <section aria-label={t("recurrencePreview.ariaLabel")} className="rounded-md border border-gray-200">
    <div className="border-b border-gray-200 px-3 py-2 text-sm font-medium">{t("recurrencePreview.occurrences", { count: formatNumber(preview.occurrenceCount) })}</div>
    <ul className="max-h-56 overflow-y-auto">{preview.occurrences.map((item) => <li key={item.date} className="flex justify-between gap-3 border-b border-gray-100 px-3 py-2 text-sm last:border-0"><span>{formatCivilDate(item.date)}</span><span className={item.conflicts.length ? "text-red-700" : "text-green-700"}>{item.conflicts.length ? item.conflicts.map(conflictLabel).join(", ") : t("recurrencePreview.available")}</span></li>)}</ul>
  </section>;
}
