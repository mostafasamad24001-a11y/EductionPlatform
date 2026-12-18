import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { AttendanceStatus } from "@education-template/shared";
import { useMyAttendance } from "./use-my-attendance";
import { useReportGate } from "@/features/reports/report-gate";
import { mapAttendanceError } from "./attendance-error-map";
import { formatCivilDate, formatCivilTime } from "../localization/formatters";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";

const ATTENDANCE_STATUS_LABEL_KEYS = {
  present: "status.present",
  absent: "status.absent",
  late: "status.late",
  excused: "status.excused",
} as const;

export function MyAttendancePage() {
  const { t } = useTranslation("attendance");
  const reportGate = useReportGate();
  const [status, setStatus] = useState<AttendanceStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [offset, setOffset] = useState(0);
  const query = useMyAttendance({ status: status || undefined,
    dateFrom: dateFrom && dateTo ? dateFrom : undefined, dateTo: dateFrom && dateTo ? dateTo : undefined,
    limit: 50, offset });
  return <div className="campus-page attendance-page">
    <AcademicPageHero icon="attendance" title={t("page.title")} description={t("page.description")}
      action={reportGate.ownAttendanceRead ? <Link className="hero-action-button" to="/attendance/report">{t("page.ownReport")}</Link> : undefined} />
    <div className="attendance-filter-bar"><label><span>{t("filter.status")}</span><select aria-label={t("filter.status")} value={status}
      onChange={(event) => { setStatus(event.target.value as AttendanceStatus | ""); setOffset(0); }}>
      <option value="">{t("filter.allStatuses")}</option><option value="present">{t("status.present")}</option><option value="absent">{t("status.absent")}</option>
      <option value="late">{t("status.late")}</option><option value="excused">{t("status.excused")}</option></select></label>
      <label><span>{t("filter.fromDate")}</span><input aria-label={t("filter.fromDate")} type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setOffset(0); }} /></label>
      <label><span>{t("filter.toDate")}</span><input aria-label={t("filter.toDate")} type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setOffset(0); }} /></label>
    </div>
    {query.isPending ? <div className="attendance-history-list" aria-busy="true">{[0,1,2].map((key)=><div className="attendance-history-skeleton" key={key}/>)}</div> : query.isError ? <div className="work-state work-state-error" role="alert"><span>{t(mapAttendanceError(query.error))}</span><button type="button" onClick={() => void query.refetch()}>{t("page.retry")}</button></div> :
      query.data?.attendance.length ? <div className="attendance-history-list">{query.data.attendance.map((item) => <article key={item.id}
        className="attendance-history-card"><span className="attendance-history-icon"><AcademicIcon name="attendance" size={22} /></span><div className="attendance-history-main">
          <div className="attendance-history-title"><h2 dir="auto">{item.session.subject.name}</h2><span className={`attendance-state state-${item.status}`}>{t(ATTENDANCE_STATUS_LABEL_KEYS[item.status])}</span></div>
          <p>{formatCivilDate(item.session.date)} <span aria-hidden="true">·</span> {formatCivilTime(item.session.startTime)}–{formatCivilTime(item.session.endTime)}</p>
          {item.session.sessionType ? <span className="attendance-session-type">{item.session.sessionType.name}</span> : null}
          {item.session.status === "cancelled" ? <span className="attendance-cancelled">{t("session.cancelled")}</span> : null}
        </div></article>)}</div> : <div className="work-state work-state-empty"><span className="empty-icon"><AcademicIcon name="attendance" size={24} /></span><h2>{t("state.empty")}</h2></div>}
    <div className="work-pagination"><button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>{t("pagination.previous")}</button>
      <button type="button" disabled={!query.data?.hasMore} onClick={() => setOffset(offset + 50)}>{t("pagination.next")}</button></div>
  </div>;
}
