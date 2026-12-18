import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OfferingDiscoveryItem } from "@education-template/shared";
import { OfferingSelector } from "./OfferingSelector";
import { TeacherMultiSelect } from "./TeacherMultiSelect";
import { RecurrenceRuleFields } from "./RecurrenceRuleFields";
import { RecurrencePreview } from "./RecurrencePreview";
import { RecurrenceGenerateConfirmDialog } from "./RecurrenceGenerateConfirmDialog";
import { buildRecurrenceDefinition, recurrenceDefinitionFingerprint } from "./recurrence-form-utils";
import { useRecurrenceGeneration } from "./use-recurrence-generation";
import { mapRecurrenceError } from "./recurrence-error-map";
import type { RoomSummary, SessionTypeSummary } from "@education-template/shared";
import { ScheduledSessionClassificationFields } from "./ScheduledSessionClassificationFields";

export function RecurrenceSessionForm({ anchorDate, onClose, onSaved }: { anchorDate: string; onClose: () => void; onSaved: () => void }): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const [offering, setOffering] = useState<OfferingDiscoveryItem | null>(null);
  const [teacherIds, setTeacherIds] = useState<string[]>([]);
  const [intervalWeeks, setIntervalWeeks] = useState(1);
  const [weekdays, setWeekdays] = useState<number[]>([1]);
  const [startsOn, setStartsOn] = useState(anchorDate);
  const [terminationType, setTerminationType] = useState<"endsOn" | "occurrenceCount">("occurrenceCount");
  const [endsOn, setEndsOn] = useState(anchorDate);
  const [occurrenceCount, setOccurrenceCount] = useState(8);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [sessionType, setSessionType] = useState<SessionTypeSummary | null>(null);
  const [previewFingerprint, setPreviewFingerprint] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const mutations = useRecurrenceGeneration();
  const definition = useMemo(() => buildRecurrenceDefinition({
    subjectOfferingId: offering?.subjectOfferingId ?? "", intervalWeeks, weekdays, startsOn,
    terminationType, endsOn, occurrenceCount, startTime, endTime,
    teacherMembershipIds: teacherIds, roomId: room?.id ?? null, sessionTypeId: sessionType?.id ?? null, location, notes,
  }), [offering, intervalWeeks, weekdays, startsOn, terminationType, endsOn, occurrenceCount, startTime, endTime, teacherIds, room, sessionType, location, notes]);
  const fingerprint = recurrenceDefinitionFingerprint(definition);
  const currentPreview = previewFingerprint === fingerprint ? mutations.preview.data : undefined;
  const pending = mutations.preview.isPending || mutations.create.isPending;

  const handlePreview = async () => {
    setError(null); setConfirming(false);
    if (!offering) { setError(t("errors.offeringRequired")); return; }
    try { await mutations.preview.mutateAsync(definition); setPreviewFingerprint(fingerprint); }
    catch (caught) { setPreviewFingerprint(null); setError(mapRecurrenceError(caught)); }
  };
  const generate = async () => {
    if (!currentPreview?.canGenerate) return;
    setError(null);
    try { await mutations.create.mutateAsync({ definition, idempotencyKey }); onSaved(); }
    catch (caught) { setError(mapRecurrenceError(caught)); setConfirming(false); }
  };

  return <div className="space-y-4">
    <OfferingSelector value={offering} disabled={pending} onChange={(value) => { setOffering(value); setTeacherIds([]); setConfirming(false); }} />
    {offering ? <TeacherMultiSelect subjectOfferingId={offering.subjectOfferingId} value={teacherIds} onChange={(ids) => { setTeacherIds(ids); setConfirming(false); }} disabled={pending} /> : null}
    <ScheduledSessionClassificationFields room={room} sessionType={sessionType} onRoomChange={(value) => { setRoom(value); setConfirming(false); }} onSessionTypeChange={(value) => { setSessionType(value); setConfirming(false); }} disabled={pending} />
    <RecurrenceRuleFields intervalWeeks={intervalWeeks} weekdays={weekdays} startsOn={startsOn} terminationType={terminationType} endsOn={endsOn} occurrenceCount={occurrenceCount} startTime={startTime} endTime={endTime} location={location} notes={notes} disabled={pending} onChange={(patch) => {
      if (patch.intervalWeeks !== undefined) setIntervalWeeks(patch.intervalWeeks);
      if (patch.weekdays) setWeekdays(patch.weekdays);
      if (patch.startsOn !== undefined) setStartsOn(patch.startsOn);
      if (patch.terminationType) setTerminationType(patch.terminationType);
      if (patch.endsOn !== undefined) setEndsOn(patch.endsOn);
      if (patch.occurrenceCount !== undefined) setOccurrenceCount(patch.occurrenceCount);
      if (patch.startTime !== undefined) setStartTime(patch.startTime);
      if (patch.endTime !== undefined) setEndTime(patch.endTime);
      if (patch.location !== undefined) setLocation(patch.location);
      if (patch.notes !== undefined) setNotes(patch.notes);
      setConfirming(false);
    }} />
    {currentPreview ? <RecurrencePreview preview={currentPreview} /> : null}
    {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
     {confirming && currentPreview?.canGenerate ? <RecurrenceGenerateConfirmDialog count={currentPreview.occurrenceCount} pending={mutations.create.isPending} onConfirm={() => void generate()} onCancel={() => setConfirming(false)} /> : <div className="flex justify-end gap-2 border-t border-gray-200 pt-4"><button type="button" disabled={pending} onClick={onClose} className="rounded border border-gray-300 px-3 py-1.5 text-sm">{t("actions.cancel")}</button><button type="button" disabled={pending} onClick={() => void handlePreview()} className="rounded border border-blue-600 px-3 py-1.5 text-sm text-blue-700">{mutations.preview.isPending ? t("actions.previewing") : t("actions.preview")}</button><button type="button" disabled={pending || !currentPreview?.canGenerate} onClick={() => setConfirming(true)} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white disabled:bg-gray-300">{t("actions.generate")}</button></div>}
  </div>;
}
