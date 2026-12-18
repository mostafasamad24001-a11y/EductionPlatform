import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { RoomResponse } from "@education-template/shared";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";
import { useRoomMutations } from "./use-room-mutations";
import { mapRoomError } from "./room-error-map";
import { roomCreatePayload, roomUpdatePayload } from "./room-form-utils";

export function RoomFormDrawer({ room, onClose }: { room?: RoomResponse; onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, { onEscape: onClose });
  const [value, setValue] = useState({ name: room?.name ?? "", code: room?.code ?? "", building: room?.building ?? "", floor: room?.floor ?? "" });
  const [error, setError] = useState<string | null>(null); const mutations = useRoomMutations();
  const patch = room ? roomUpdatePayload(room, value) : null; const dirty = room ? Object.keys(patch!).length > 0 : value.name.trim().length > 0;
  const submit = async (event: React.FormEvent) => { event.preventDefault(); if (!dirty) return;
    try { if (room) await mutations.update.mutateAsync({ id: room.id, input: patch! });
      else await mutations.create.mutateAsync(roomCreatePayload(value)); onClose(); }
    catch (caught) { setError(mapRoomError(caught)); } };
  return <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={room ? t("rooms.edit") : t("rooms.new")} tabIndex={-1} className="app-dialog-overlay-safe-roomy fixed inset-0 z-50 bg-black/30 p-6">
    <form onSubmit={(e) => void submit(e)} className="app-dialog-surface mx-auto max-w-lg space-y-4 rounded bg-white p-5">
      <h2 className="text-lg font-semibold">{room ? t("rooms.edit") : t("rooms.new")}</h2>
      {(["name", "code", "building", "floor"] as const).map((field) => <label key={field} className="block text-sm">{t(`rooms.${field}`)}
        <input required={field === "name"} value={value[field]} onChange={(e) => setValue({ ...value, [field]: e.target.value })}
          className="mt-1 w-full rounded border px-3 py-2" /></label>)}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose}>{t("actions.cancel")}</button>
        <button type="submit" disabled={!dirty || mutations.create.isPending || mutations.update.isPending} className="rounded bg-blue-600 px-3 py-2 text-white">{t("actions.saveChanges")}</button></div>
    </form></div>;
}
