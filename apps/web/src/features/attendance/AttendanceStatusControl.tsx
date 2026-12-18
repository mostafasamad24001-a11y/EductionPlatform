import { useTranslation } from "react-i18next";
import type { AttendanceStatus } from "@education-template/shared";

export function AttendanceStatusControl({ value, disabled, onChange }: {
  value: AttendanceStatus | null; disabled: boolean; onChange: (value: AttendanceStatus | null) => void;
}) {
  const { t } = useTranslation("attendance");
  return <select aria-label={t("statusControl.aria")} value={value ?? ""} disabled={disabled}
    onChange={(event) => onChange((event.target.value || null) as AttendanceStatus | null)}
    className="rounded-md border border-gray-300 px-2 py-1 text-sm disabled:bg-gray-100">
    <option value="">{t("statusControl.unmarked")}</option><option value="present">{t("status.present")}</option>
    <option value="absent">{t("status.absent")}</option><option value="late">{t("status.late")}</option><option value="excused">{t("status.excused")}</option>
  </select>;
}
