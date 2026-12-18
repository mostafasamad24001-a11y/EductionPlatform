import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SessionTypeResponse } from "@education-template/shared";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";
import { useSessionTypeMutations } from "./use-session-type-mutations";
import { mapSessionTypeError } from "./session-type-error-map";
import { sessionTypeCreatePayload, sessionTypeUpdatePayload } from "./session-type-form-utils";

export function SessionTypeFormDrawer({ value, onClose }: { value?: SessionTypeResponse; onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, { onEscape: onClose });
  const [form, setForm] = useState({ name: value?.name ?? "", code: value?.code ?? "" });
  const [error, setError] = useState<string | null>(null);
  const mutations = useSessionTypeMutations();
  const patch = value ? sessionTypeUpdatePayload(value, form) : null;
  const dirty = value ? Object.keys(patch!).length > 0 : form.name.trim().length > 0;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dirty) return;
    try {
      if (value) await mutations.update.mutateAsync({ id: value.id, input: patch! });
      else await mutations.create.mutateAsync(sessionTypeCreatePayload(form));
      onClose();
    } catch (caught) { setError(mapSessionTypeError(caught)); }
  };
  return <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={value ? t("sessionTypes.edit") : t("sessionTypes.new")} tabIndex={-1} className="app-dialog-overlay-safe-roomy fixed inset-0 z-50 bg-black/30 p-6">
    <form onSubmit={(event) => void submit(event)} className="app-dialog-surface mx-auto max-w-lg space-y-4 rounded bg-white p-5">
      <h2 className="text-lg font-semibold">{value ? t("sessionTypes.edit") : t("sessionTypes.new")}</h2>
      <label className="block text-sm">{t("sessionTypes.name")}<input required maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></label>
      <label className="block text-sm">{t("sessionTypes.code")}<input maxLength={50} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></label>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose}>{t("actions.cancel")}</button><button type="submit" disabled={!dirty || mutations.create.isPending || mutations.update.isPending} className="rounded bg-blue-600 px-3 py-2 text-white">{t("actions.saveChanges")}</button></div>
    </form>
  </div>;
}
