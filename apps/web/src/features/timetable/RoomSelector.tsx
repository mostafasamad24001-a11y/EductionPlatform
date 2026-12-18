import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { RoomSummary } from "@education-template/shared";
import { useRooms } from "./rooms/use-rooms";

export function RoomSelector({ value, onChange, disabled }: { value: RoomSummary | null; onChange: (room: RoomSummary | null) => void; disabled?: boolean }) {
  const { t } = useTranslation("timetable");
  const [q, setQ] = useState(""); const result = useRooms({ q: q.trim() || undefined, status: "active", limit: 50, offset: 0 });
  return <fieldset disabled={disabled} className="space-y-1"><label className="block text-sm font-medium">{t("rooms.title")}
    <input aria-label={t("rooms.search")} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("rooms.search")} className="mt-1 w-full rounded border px-3 py-2" /></label>
    {value ? <div className="flex justify-between rounded border bg-gray-50 p-2 text-sm"><span>{value.name}{value.status === "archived" ? ` ${t("card.archived")}` : ""}</span><button type="button" onClick={() => onChange(null)}>{t("actions.clear")}</button></div> : null}
    <ul className="max-h-36 overflow-y-auto rounded border">{(result.data?.rooms ?? []).filter((room) => room.id !== value?.id).map((room) =>
      <li key={room.id}><button type="button" onClick={() => onChange(room)} className="w-full p-2 text-start text-sm"><strong dir="auto">{room.name}</strong>
        <span className="ms-2 text-gray-500">{room.code ? <bdi dir="ltr">{room.code}</bdi> : null}{room.code && (room.building || room.floor) ? " · " : null}{room.building ? <bdi dir="auto">{room.building}</bdi> : null}{room.building && room.floor ? " · " : null}{room.floor ? <bdi dir="auto">{room.floor}</bdi> : null}</span></button></li>)}</ul>
  </fieldset>;
}
