import { useTranslation } from "react-i18next";
import type { AttendanceRosterResponse, AttendanceStatus } from "@education-template/shared";
import { AttendanceStatusControl } from "./AttendanceStatusControl";

const ELIGIBILITY_LABEL_KEYS = {
  current: "eligibility.current",
  historical: "eligibility.historical",
} as const;

export function AttendanceRosterTable({ entries, canWrite, values, onChange }: {
  entries: AttendanceRosterResponse["entries"]; canWrite: boolean;
  values: ReadonlyMap<string, AttendanceStatus | null>;
  onChange: (id: string, value: AttendanceStatus | null) => void;
}) {
  const { t } = useTranslation("attendance");
  return <div role="region" tabIndex={0} aria-label={t("table.rosterRegion")} className="attendance-roster-table-wrap"><table className="attendance-roster-table min-w-full divide-y divide-gray-200">
    <thead><tr><th className="px-4 py-3 text-start text-sm">{t("table.student")}</th><th className="px-4 py-3 text-start text-sm">{t("table.eligibility")}</th>
      <th className="px-4 py-3 text-start text-sm">{t("table.attendance")}</th></tr></thead>
    <tbody className="divide-y divide-gray-100">{entries.map((entry) => {
      const editable = canWrite && entry.eligibility === "current";
      const displayName = entry.student.displayName ?? t("table.unnamedStudent");
      const initials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toLocaleUpperCase();
      return <tr key={entry.offeringEnrollmentId}><td data-label={t("table.student")} className="px-4 py-3 text-sm">
        <div className="attendance-student"><span className="attendance-avatar">{entry.student.avatarUrl ? <img src={entry.student.avatarUrl} alt="" /> : initials}</span>
          <span className="attendance-student-name" dir="auto">{displayName}</span></div></td>
        <td data-label={t("table.eligibility")} className="px-4 py-3 text-sm"><span className={`attendance-eligibility eligibility-${entry.eligibility}`}>{t(ELIGIBILITY_LABEL_KEYS[entry.eligibility])}</span></td><td data-label={t("table.attendance")} className="px-4 py-3">
          <AttendanceStatusControl value={values.has(entry.offeringEnrollmentId) ? values.get(entry.offeringEnrollmentId)! : entry.status}
            disabled={!editable} onChange={(value) => onChange(entry.offeringEnrollmentId, value)} />
        </td></tr>;
    })}</tbody>
  </table></div>;
}
