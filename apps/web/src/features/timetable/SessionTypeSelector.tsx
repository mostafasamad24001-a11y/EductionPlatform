import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SessionTypeSummary } from "@education-template/shared";
import { useSessionTypes } from "./session-types/use-session-types";

export function SessionTypeSelector({ value, onChange, disabled }: {
  value: SessionTypeSummary | null;
  onChange: (value: SessionTypeSummary | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const [q, setQ] = useState("");
  const query = useSessionTypes({ q: q.trim() || undefined, status: "active", limit: 50, offset: 0 });
  return <fieldset disabled={disabled} className="space-y-1"><label className="block text-sm font-medium">{t("sessionTypes.title")}<input aria-label={t("sessionTypes.search")} value={q} onChange={(event) => setQ(event.target.value)} placeholder={t("sessionTypes.search")} className="mt-1 w-full rounded border px-3 py-2" /></label>
    {value ? <div className="flex justify-between rounded border bg-gray-50 p-2 text-sm"><span>{value.name}{value.status === "archived" ? ` ${t("card.archived")}` : ""}</span><button type="button" onClick={() => onChange(null)}>{t("actions.clear")}</button></div> : null}
    <ul className="max-h-36 overflow-y-auto rounded border">{(query.data?.sessionTypes ?? []).filter((item) => item.id !== value?.id).map((item) => <li key={item.id}><button type="button" onClick={() => onChange(item)} className="w-full p-2 text-start text-sm"><strong dir="auto">{item.name}</strong>{item.code ? <bdi dir="ltr" className="ms-2 text-gray-500">{item.code}</bdi> : null}</button></li>)}</ul>
  </fieldset>;
}
