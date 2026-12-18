import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { formatCivilDate, formatCivilTime } from "@/features/localization/formatters";
import { useTimetableManageGate } from "../timetable-manage-gate";
import { RecurrenceDetailDrawer } from "./RecurrenceDetailDrawer";
import { useRecurrenceRules } from "./use-recurrence-rules";

export function RecurrenceHistoryPage() {
  const gate = useTimetableManageGate();
  const scopeKey = [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId].join(":");
  return <RecurrenceHistoryScope key={scopeKey} />;
}

function RecurrenceHistoryScope() {
  const { t } = useTranslation("timetable");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const query = useRecurrenceRules(50, offset);
  return <div className="space-y-4"><div><Link to="/timetable"><span aria-hidden="true" className="directional-arrow">←</span>{" "}{t("navigation.title")}</Link><h1 className="text-2xl font-bold">{t("recurrence.history")}</h1></div>
    {query.isLoading ? <p>{t("recurrence.loadingRules")}</p> : query.isError ? <p role="alert">{t("recurrence.loadRulesError")}</p> : <ul className="divide-y rounded border bg-white">{(query.data?.recurrenceRules ?? []).map((rule) => <li key={rule.id} className="flex justify-between p-3"><div><strong>{rule.subject.name}</strong><p className="text-sm text-gray-600">{formatCivilDate(rule.startsOn)} · {formatCivilTime(rule.startTime)}–{formatCivilTime(rule.endTime)}</p></div><button onClick={() => setSelected(rule.id)}>{t("recurrence.viewHistory")}</button></li>)}</ul>}
    <div className="flex gap-2"><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>{t("pagination.previous")}</button><button disabled={!query.data?.hasMore} onClick={() => setOffset(offset + 50)}>{t("pagination.next")}</button></div>
    {selected ? <RecurrenceDetailDrawer id={selected} onClose={() => setSelected(null)} /> : null}
  </div>;
}
