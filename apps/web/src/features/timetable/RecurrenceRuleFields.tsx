import { useTranslation } from "react-i18next";

const WEEKDAYS = [
  [1, "monday"], [2, "tuesday"], [3, "wednesday"], [4, "thursday"],
  [5, "friday"], [6, "saturday"], [7, "sunday"],
] as const;

export function RecurrenceRuleFields({
  intervalWeeks, weekdays, startsOn, terminationType, endsOn, occurrenceCount,
  startTime, endTime, location, notes, disabled, onChange,
}: {
  intervalWeeks: number; weekdays: number[]; startsOn: string;
  terminationType: "endsOn" | "occurrenceCount"; endsOn: string; occurrenceCount: number;
  startTime: string; endTime: string; location: string; notes: string; disabled?: boolean;
  onChange: (patch: Partial<{ intervalWeeks: number; weekdays: number[]; startsOn: string; terminationType: "endsOn" | "occurrenceCount"; endsOn: string; occurrenceCount: number; startTime: string; endTime: string; location: string; notes: string }>) => void;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const toggleDay = (day: number) => onChange({ weekdays: weekdays.includes(day) ? weekdays.filter((item) => item !== day) : [...weekdays, day].sort() });
  const inputClass = "block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100";
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3">
      <label className="text-sm font-medium text-gray-700">{t("fields.startsOn")}<input aria-label={t("fields.startsOn")} type="date" value={startsOn} disabled={disabled} onChange={(e) => onChange({ startsOn: e.target.value })} className={inputClass} /></label>
      <label className="text-sm font-medium text-gray-700">{t("fields.repeatEvery")}<input aria-label={t("fields.intervalWeeks")} type="number" min={1} max={4} value={intervalWeeks} disabled={disabled} onChange={(e) => onChange({ intervalWeeks: Number(e.target.value) })} className={inputClass} /><span className="font-normal">{t("fields.weeks")}</span></label>
    </div>
    <fieldset disabled={disabled}><legend className="mb-1 text-sm font-medium text-gray-700">{t("fields.weekdays")}</legend><div className="grid grid-cols-2 gap-1 sm:grid-cols-3">{WEEKDAYS.map(([day, key]) => <label key={day} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={weekdays.includes(day)} onChange={() => toggleDay(day)} />{t(`weekdays.${key}`)}</label>)}</div></fieldset>
    <fieldset disabled={disabled}><legend className="mb-1 text-sm font-medium text-gray-700">{t("fields.ends")}</legend><label className="me-4 text-sm"><input type="radio" checked={terminationType === "endsOn"} onChange={() => onChange({ terminationType: "endsOn" })} /> {t("fields.onDate")}</label><label className="text-sm"><input type="radio" checked={terminationType === "occurrenceCount"} onChange={() => onChange({ terminationType: "occurrenceCount" })} /> {t("fields.afterCount")}</label>
      {terminationType === "endsOn" ? <input aria-label={t("fields.endsOn")} type="date" value={endsOn} onChange={(e) => onChange({ endsOn: e.target.value })} className={`mt-2 ${inputClass}`} /> : <input aria-label={t("fields.occurrenceCount")} type="number" min={1} max={64} value={occurrenceCount} onChange={(e) => onChange({ occurrenceCount: Number(e.target.value) })} className={`mt-2 ${inputClass}`} />}</fieldset>
    <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium text-gray-700">{t("fields.startTime")}<input type="time" value={startTime} disabled={disabled} onChange={(e) => onChange({ startTime: e.target.value })} className={inputClass} /></label><label className="text-sm font-medium text-gray-700">{t("fields.endTime")}<input type="time" value={endTime} disabled={disabled} onChange={(e) => onChange({ endTime: e.target.value })} className={inputClass} /></label></div>
    <label className="block text-sm font-medium text-gray-700">{t("fields.location")}<input maxLength={255} value={location} disabled={disabled} onChange={(e) => onChange({ location: e.target.value })} className={inputClass} /></label>
    <label className="block text-sm font-medium text-gray-700">{t("fields.notes")}<textarea dir="auto" maxLength={2000} rows={3} value={notes} disabled={disabled} onChange={(e) => onChange({ notes: e.target.value })} className={inputClass} /></label>
  </div>;
}
