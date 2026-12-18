import type { SessionTypeResponse } from "@education-template/shared";
import { useTranslation } from "react-i18next";

export function SessionTypeList({ values, onEdit, onStatus }: {
  values: SessionTypeResponse[];
  onEdit: (value: SessionTypeResponse) => void;
  onStatus: (value: SessionTypeResponse) => void;
}) {
  const { t } = useTranslation("timetable");
  return <ul className="divide-y rounded border bg-white">{values.map((value) => <li key={value.id} className="flex items-center justify-between p-3">
    <div><p className="font-medium">{value.name}</p><p className="text-sm text-gray-600">{value.code ?? t("sessionTypes.noCode")}</p></div>
    <div className="flex gap-2"><span className="text-sm">{value.status === "active" ? t("status.active") : t("status.archived")}</span><button onClick={() => onEdit(value)}>{t("actions.edit")}</button><button onClick={() => onStatus(value)}>{value.status === "active" ? t("actions.archive") : t("actions.reactivate")}</button></div>
  </li>)}</ul>;
}
