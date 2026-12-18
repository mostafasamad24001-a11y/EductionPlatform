import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import type { AttendanceStatus } from "@education-template/shared";
import { useAttendanceGate } from "./attendance-gate";
import { useAttendanceRoster } from "./use-attendance-roster";
import { useAttendanceMutation } from "./use-attendance-mutation";
import { AttendanceRosterTable } from "./AttendanceRosterTable";
import { mapAttendanceError } from "./attendance-error-map";
import { formatCivilDate, formatCivilTime } from "../localization/formatters";
import { formatNumber } from "@/features/localization/formatters";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";

export function AttendanceRosterPage() {
  const { t } = useTranslation("attendance");
  const { sessionId = "" } = useParams();
  const gate = useAttendanceGate();
  const [offset, setOffset] = useState(0);
  const [dirty, setDirty] = useState<Map<string, AttendanceStatus | null>>(new Map());
  const query = useAttendanceRoster(sessionId, { limit: 50, offset });
  const mutation = useAttendanceMutation(sessionId);
  const scopeKey = `${gate.applicationUserId}:${gate.institutionMembershipId}:${gate.institutionId}:${sessionId}:${offset}:${gate.canRecord}`;
  useEffect(() => setDirty(new Map()), [scopeKey]);
  if (!gate.canRecord) return <div className="work-state work-state-empty"><p>{t("page.managementUnavailable")}</p></div>;
  if (query.isPending) return <div className="campus-page attendance-roster-page" aria-busy="true" aria-label={t("state.loading")}><div className="attendance-roster-loading" /><div className="attendance-roster-loading" /></div>;
  if (query.isError || !query.data) return <div className="work-state work-state-error" role="alert"><span>{t(mapAttendanceError(query.error))}</span>
    <button type="button" onClick={() => void query.refetch()}>{t("page.retry")}</button></div>;
  const roster = query.data;
  const save = async () => {
    if (!dirty.size) return;
    await mutation.mutateAsync({ entries: [...dirty].map(([offeringEnrollmentId, status]) => ({ offeringEnrollmentId, status })) });
    setDirty(new Map());
  };
  const loadedStatusCounts: Record<AttendanceStatus | "unmarked", number> = {
    present: 0,
    absent: 0,
    late: 0,
    excused: 0,
    unmarked: 0,
  };
  for (const entry of roster.entries) {
    const currentStatus = dirty.has(entry.offeringEnrollmentId)
      ? dirty.get(entry.offeringEnrollmentId)
      : entry.status;
    loadedStatusCounts[currentStatus ?? "unmarked"] += 1;
  }
  return <div className="campus-page attendance-roster-page">
    <AcademicPageHero
      icon="attendance"
      title={t("page.titleRoster")}
      description={<><bdi dir="auto">{roster.session.subject.name}</bdi>{" · "}
        <bdi>{formatCivilDate(roster.session.date)}</bdi>{" · "}
        <bdi>{formatCivilTime(roster.session.startTime)}–{formatCivilTime(roster.session.endTime)}</bdi></>}
      action={<Link className="hero-action-button hero-action-secondary" to="/timetable"><AcademicIcon name="back" size={17} />{t("page.backToTimetable")}</Link>}
    />
    {roster.session.status === "cancelled" ? <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{t("page.cancelledReadOnly")}</p> : null}
    <section className="attendance-roster-summary" aria-label={t("page.loadedThisPage", { count: formatNumber(roster.entries.length) })}>
      <div className="attendance-count-context"><span className="attendance-count-mark"><AcademicIcon name="attendance" size={20} /></span><div><strong>{formatNumber(roster.entries.length)}</strong><span>{t("page.loadedPageLabel")}</span></div></div>
      <div className="attendance-counts" aria-live="polite" aria-atomic="true">
        {(["present", "absent", "late", "excused", "unmarked"] as const).map((status) => (
          <div className={`attendance-count-item state-${status}`} key={status}>
            <span className="attendance-count-dot" />
            <span>{status === "unmarked" ? t("statusControl.unmarked") : t(`status.${status}`)}</span>
            <strong>{formatNumber(loadedStatusCounts[status])}</strong>
          </div>
        ))}
      </div>
    </section>
    {mutation.isError ? <p role="alert" className="attendance-mutation-error">{t(mapAttendanceError(mutation.error))}</p> : null}
    <AttendanceRosterTable entries={roster.entries} canWrite={roster.canWrite} values={dirty}
      onChange={(id, value) => setDirty((current) => new Map(current).set(id, value))} />
    <div className="attendance-roster-footer"><div className="work-pagination"><button type="button" disabled={offset === 0}
       onClick={() => setOffset(Math.max(0, offset - 50))}>{t("pagination.previous")}</button><button type="button" disabled={!roster.hasMore}
       onClick={() => setOffset(offset + 50)}>{t("pagination.next")}</button></div>
      <button type="button" disabled={!roster.canWrite || dirty.size === 0 || mutation.isPending}
         onClick={() => void save()} className="attendance-save-button">{mutation.isPending ? t("page.saving") : t("page.save")}</button></div>
  </div>;
}
