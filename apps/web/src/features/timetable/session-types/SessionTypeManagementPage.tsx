import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { SessionTypeResponse, SessionTypeStatus } from "@education-template/shared";
import { useTimetableManageGate } from "../timetable-manage-gate";
import { SessionTypeFormDrawer } from "./SessionTypeFormDrawer";
import { SessionTypeList } from "./SessionTypeList";
import { useSessionTypeMutations } from "./use-session-type-mutations";
import { useSessionTypes } from "./use-session-types";

export function SessionTypeManagementPage() {
  const gate = useTimetableManageGate();
  const scopeKey = [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId].join(":");
  return <SessionTypeManagementScope key={scopeKey} />;
}

function SessionTypeManagementScope() {
  const { t } = useTranslation("timetable");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<SessionTypeStatus | undefined>();
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<SessionTypeResponse | null | undefined>(undefined);
  const query = useSessionTypes({ q: q.trim() || undefined, status, limit: 50, offset });
  const mutations = useSessionTypeMutations();
  return <div className="space-y-4"><div className="flex justify-between"><div><Link to="/timetable"><span aria-hidden="true" className="directional-arrow">←</span>{" "}{t("navigation.title")}</Link><h1 className="text-2xl font-bold">{t("sessionTypes.title")}</h1></div><button onClick={() => setEditing(null)} className="rounded bg-blue-600 px-3 py-2 text-white">{t("sessionTypes.new")}</button></div>
    <div className="flex gap-2"><input aria-label={t("sessionTypes.search")} value={q} onChange={(event) => { setQ(event.target.value); setOffset(0); }} className="rounded border px-3 py-2" /><select aria-label={t("sessionTypes.status")} value={status ?? ""} onChange={(event) => { setStatus((event.target.value || undefined) as SessionTypeStatus | undefined); setOffset(0); }}><option value="">{t("common.all")}</option><option value="active">{t("status.active")}</option><option value="archived">{t("status.archived")}</option></select></div>
    {query.isLoading ? <p>{t("sessionTypes.loading")}</p> : query.isError ? <p role="alert">{t("sessionTypes.loadError")}</p> : <SessionTypeList values={query.data?.sessionTypes ?? []} onEdit={setEditing} onStatus={(value) => void mutations.update.mutateAsync({ id: value.id, input: { status: value.status === "active" ? "archived" : "active" } })} />}
    <div className="flex gap-2"><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>{t("pagination.previous")}</button><button disabled={!query.data?.hasMore} onClick={() => setOffset(offset + 50)}>{t("pagination.next")}</button></div>
    {editing !== undefined ? <SessionTypeFormDrawer value={editing ?? undefined} onClose={() => setEditing(undefined)} /> : null}
  </div>;
}
