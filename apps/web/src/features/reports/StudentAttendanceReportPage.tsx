import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useOwnAttendanceOfferings,
  useOwnAttendanceReport,
} from "./use-reports";
import { useReportGate } from "./report-gate";
import type {
  NormalizedOfferingQuery,
  NormalizedOwnAttendanceQuery,
} from "./report-keys";
import { ReportExportButton } from "./ReportExportButton";
import "./own-attendance-report.css";

const PAGE_SIZE = 20;
const OFFERING_PAGE_SIZE = 50;
const MAX_OFFSET = 10_000;
type OfferingSelection = {
  subjectOfferingId: string;
  subjectName: string;
  termName: string;
  academicYearName: string;
};

export function StudentAttendanceReportPage(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const gate = useReportGate();
  const [offeringSearch, setOfferingSearch] = useState("");
  const [offeringPage, setOfferingPage] = useState(0);
  const [selectedOffering, setSelectedOffering] = useState("");
  const [selectedOfferingDetails, setSelectedOfferingDetails] = useState<OfferingSelection | null>(null);
  const [offeringPickerOpen, setOfferingPickerOpen] = useState(false);
  const [reportPage, setReportPage] = useState(0);
  const [draftRange, setDraftRange] = useState({ from: "", to: "" });
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const offeringQuery: NormalizedOfferingQuery = {
    search: offeringSearch,
    limit: OFFERING_PAGE_SIZE,
    offset: offeringPage * OFFERING_PAGE_SIZE,
  };
  const offeringsQuery = useOwnAttendanceOfferings(offeringQuery);
  const reportQuery: NormalizedOwnAttendanceQuery = {
    subjectOfferingId: selectedOffering,
    dateFrom: appliedRange.from || undefined,
    dateTo: appliedRange.to || undefined,
    limit: PAGE_SIZE,
    offset: reportPage * PAGE_SIZE,
  };
  const report = useOwnAttendanceReport(reportQuery);
  const invalidRange = Boolean(
    draftRange.from &&
      draftRange.to &&
      draftRange.from > draftRange.to,
  );
  const scopeKey = [
    gate.applicationUserId,
    gate.institutionMembershipId,
    gate.institutionId,
    gate.persona,
  ].join(":");
  const dateBounds = report.data?.effectiveContext.term;
  const statusLabel = useMemo(
    () =>
      ({
        present: t("attendanceReport.present"),
        absent: t("attendanceReport.absent"),
        late: t("attendanceReport.late"),
        excused: t("attendanceReport.excused"),
      }) as const,
    [t],
  );

  useEffect(() => {
    setSelectedOffering("");
    setSelectedOfferingDetails(null);
    setOfferingPickerOpen(false);
    setOfferingSearch("");
    setOfferingPage(0);
    setReportPage(0);
    setDraftRange({ from: "", to: "" });
    setAppliedRange({ from: "", to: "" });
  }, [scopeKey]);

  const formatRate = (rate: number | null) =>
    rate === null
      ? t("attendanceReport.notAvailable")
      : `${rate}%`;

  const renderDateRange = () => (
    <details className="own-report-date-filter">
      <summary>{t("attendanceReport.dateRange")}</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (invalidRange) return;
          setAppliedRange(draftRange);
          setReportPage(0);
        }}
      >
        <label>
          <span>{t("attendanceReport.from")}</span>
          <input
            type="date"
            value={draftRange.from}
            min={dateBounds?.startDate}
            max={dateBounds?.endDate}
            aria-invalid={invalidRange}
            onChange={(event) => setDraftRange((range) => ({ ...range, from: event.target.value }))}
          />
        </label>
        <label>
          <span>{t("attendanceReport.to")}</span>
          <input
            type="date"
            value={draftRange.to}
            min={dateBounds?.startDate}
            max={dateBounds?.endDate}
            aria-invalid={invalidRange}
            onChange={(event) => setDraftRange((range) => ({ ...range, to: event.target.value }))}
          />
        </label>
        {invalidRange && <p role="alert">{t("attendanceReport.invalidRange")}</p>}
        <div className="own-report-date-actions">
          <button type="submit" disabled={!selectedOffering || invalidRange}>{t("attendanceReport.apply")}</button>
          <button
            type="button"
            onClick={() => {
              setDraftRange({ from: "", to: "" });
              setAppliedRange({ from: "", to: "" });
              setReportPage(0);
            }}
          >
            {t("attendanceReport.fullTerm")}
          </button>
        </div>
      </form>
    </details>
  );

  return (
    <div className="campus-page batch5-own-report">
      <header className="own-report-hero">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">
          {t("attendanceReport.eyebrow")}
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950 sm:text-3xl">
          {t("attendanceReport.title")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          {t("attendanceReport.subtitle")}
        </p>
      </header>

      <section className="own-report-controls" aria-label={t("attendanceReport.offering")}>
        {selectedOfferingDetails ? (
          <div className="own-report-selected">
            <div>
              <span>{t("attendanceReport.selectedOffering")}</span>
              <strong dir="auto">{selectedOfferingDetails.subjectName}</strong>
              <small dir="auto">{selectedOfferingDetails.termName} · {selectedOfferingDetails.academicYearName}</small>
            </div>
            <button
              type="button"
              aria-expanded={offeringPickerOpen}
              aria-controls="own-report-offering-picker"
              onClick={() => setOfferingPickerOpen((open) => !open)}
            >
              {offeringPickerOpen ? t("attendanceReport.closeOfferings") : t("attendanceReport.changeOffering")}
            </button>
          </div>
        ) : (
          <h2 className="own-report-offering-heading">{t("attendanceReport.offering")}</h2>
        )}
        <div id="own-report-offering-picker" className="own-report-offering-picker" hidden={Boolean(selectedOffering) && !offeringPickerOpen}>
            <label htmlFor="own-report-offering-search">{t("attendanceReport.offering")}</label>
            <input
              id="own-report-offering-search"
              type="search"
              dir="auto"
              maxLength={100}
              value={offeringSearch}
              onChange={(event) => {
                setOfferingSearch(event.target.value);
                setOfferingPage(0);
              }}
              placeholder={t("attendanceReport.searchOfferings")}
            />
            <div className="own-report-offering-list" aria-busy={offeringsQuery.isLoading}>
              {offeringsQuery.isLoading && <p role="status">{t("attendanceReport.loading")}</p>}
              {offeringsQuery.isError && (
                <div role="alert">
                  {t("attendanceReport.loadError")}{" "}
                  <button type="button" onClick={() => void offeringsQuery.refetch()}>{t("attendanceReport.retry")}</button>
                </div>
              )}
              {!offeringsQuery.isLoading && !offeringsQuery.isError && (offeringsQuery.data?.offerings.length ?? 0) === 0 && (
                <p>{t("attendanceReport.noOfferings")}</p>
              )}
              {offeringsQuery.data?.offerings.map((item) => (
                <button
                  key={item.subjectOfferingId}
                  type="button"
                  aria-pressed={selectedOffering === item.subjectOfferingId}
                  onClick={() => {
                    setSelectedOffering(item.subjectOfferingId);
                    setSelectedOfferingDetails({
                      subjectOfferingId: item.subjectOfferingId,
                      subjectName: item.subjectName,
                      termName: item.termName,
                      academicYearName: item.academicYearName,
                    });
                    setOfferingPickerOpen(false);
                    setReportPage(0);
                    setDraftRange({ from: "", to: "" });
                    setAppliedRange({ from: "", to: "" });
                  }}
                >
                  <span dir="auto">{item.subjectName}</span>
                  <small dir="auto">{item.termName} · {item.academicYearName}</small>
                </button>
              ))}
            </div>
            <div className="own-report-offering-pagination">
              <button type="button" disabled={offeringPage === 0} onClick={() => setOfferingPage((page) => Math.max(0, page - 1))}>{t("attendanceReport.previous")}</button>
              <button
                type="button"
                disabled={!offeringsQuery.data?.hasMore || (offeringPage + 1) * OFFERING_PAGE_SIZE > MAX_OFFSET}
                onClick={() => setOfferingPage((page) => page + 1)}
              >
                {t("attendanceReport.next")}
              </button>
            </div>
        </div>
      </section>

      {!selectedOffering && (
        <p role="status" className="rounded-2xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">
          {t("attendanceReport.chooseOffering")}
        </p>
      )}
      {report.isLoading && (
        <p role="status" className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-600">
          {t("attendanceReport.loading")}
        </p>
      )}
      {report.isError && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {t("attendanceReport.loadError")}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void report.refetch()}>
            {t("attendanceReport.retry")}
          </button>
        </div>
      )}
      {selectedOffering && !report.data ? renderDateRange() : null}
      {report.data && (
        <>
          <div className="own-report-export">
            <ReportExportButton
              reportKey="attendance-own"
              subjectOfferingId={selectedOffering}
              filters={{
                dateFrom: appliedRange.from || undefined,
                dateTo: appliedRange.to || undefined,
              }}
            />
          </div>
          <section className="own-report-summary" aria-label={t("attendanceReport.summary")}>
            <div className="own-report-primary-metrics">
              <MetricCard prominent label={t("attendanceReport.attendanceRate")} value={formatRate(report.data.summary.attendanceRate)} />
              <MetricCard label={statusLabel.present} value={report.data.summary.presentCount} />
              <MetricCard label={statusLabel.absent} value={report.data.summary.absentCount} />
              <MetricCard label={statusLabel.late} value={report.data.summary.lateCount} />
            </div>
            {report.data.summary.calculationState !== "VALID" && (
              <aside
                className="own-report-calculation-notice"
                data-state={report.data.summary.calculationState}
                role="status"
                aria-live="polite"
              >
                {t(`attendanceReport.calculationNotice.${report.data.summary.calculationState}`)}
              </aside>
            )}
            <details className="own-report-breakdown">
              <summary>{t("attendanceReport.secondaryBreakdown")}</summary>
              <div className="own-report-secondary-metrics">
                <MetricCard label={t("attendanceReport.countableSessions")} value={report.data.summary.countableSessions} />
                <MetricCard label={t("attendanceReport.recordedSessions")} value={report.data.summary.recordedSessions} />
                <MetricCard label={t("attendanceReport.missing")} value={report.data.summary.missingCount} />
                <MetricCard label={statusLabel.excused} value={report.data.summary.excusedCount} />
                <MetricCard label={t("attendanceReport.absenceRate")} value={formatRate(report.data.summary.absenceRate)} />
                <MetricCard label={t("attendanceReport.calculationState")} value={t(`attendanceReport.calculation.${report.data.summary.calculationState}`)} />
                <MetricCard label={t("attendanceReport.academicYear")} value={report.data.effectiveContext.academicYear.name} />
                <MetricCard label={t("attendanceReport.currentRisk")} value={t(`attendanceReport.risk.${report.data.summary.currentRiskState}`)} />
              </div>
            </details>
          </section>
          {renderDateRange()}

          <section className="own-report-details">
            <div className="border-b border-slate-200 px-4 py-4 sm:px-5">
              <h2 className="font-semibold text-slate-900">{t("attendanceReport.sessionDetails")}</h2>
              <p className="mt-1 text-xs text-slate-500">
                {report.data.subjectOffering.subjectName} · {report.data.subjectOffering.termName}
              </p>
            </div>
            {report.data.items.length === 0 ? (
              <p role="status" className="p-5 text-sm text-slate-600">{t("attendanceReport.noRecordedSessions")}</p>
            ) : (
              <>
              <div className="own-report-table-wrap">
                <table tabIndex={0} aria-label={t("attendanceReport.sessionDetails")} className="own-report-table">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3 text-start font-semibold">{t("attendanceReport.sessionDate")}</th>
                      <th scope="col" className="px-4 py-3 text-start font-semibold">{t("attendanceReport.startTime")}</th>
                      <th scope="col" className="px-4 py-3 text-start font-semibold">{t("attendanceReport.subject")}</th>
                      <th scope="col" className="px-4 py-3 text-start font-semibold">{t("attendanceReport.sessionType")}</th>
                      <th scope="col" className="px-4 py-3 text-start font-semibold">{t("attendanceReport.status")}</th>
                      <th scope="col" className="px-4 py-3 text-start font-semibold">{t("attendanceReport.sessionStatus")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.data.items.map((item, index) => (
                      <tr key={`${item.sessionDate}-${item.startTime}-${index}`}>
                        <td dir="ltr" className="whitespace-nowrap px-4 py-3 text-start">{item.sessionDate}</td>
                        <td dir="ltr" className="whitespace-nowrap px-4 py-3 text-start">{item.startTime.slice(0, 5)}</td>
                        <td dir="auto" className="px-4 py-3">
                          {item.subjectName}{item.subjectCode ? ` (${item.subjectCode})` : ""}
                        </td>
                        <td dir="auto" className="px-4 py-3">{item.sessionTypeName || t("attendanceReport.notAvailable")}</td>
                        <td className="px-4 py-3">{statusLabel[item.status]}</td>
                        <td className="px-4 py-3">
                          {item.sessionStatus === "cancelled"
                            ? t("attendanceReport.cancelled")
                            : t("attendanceReport.scheduled")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="own-report-mobile-list" aria-label={t("attendanceReport.sessionDetails")}>
                {report.data.items.map((item, index) => (
                  <li key={`mobile-${item.sessionDate}-${item.startTime}-${index}`}>
                    <article className="own-report-session-card">
                      <div className="own-report-session-heading">
                        <time dir="ltr" dateTime={`${item.sessionDate}T${item.startTime}`}>{item.sessionDate}</time>
                        <span className="own-report-session-attendance">{statusLabel[item.status]}</span>
                      </div>
                      <dl>
                        <div><dt>{t("attendanceReport.startTime")}</dt><dd dir="ltr">{item.startTime.slice(0, 5)}</dd></div>
                        <div><dt>{t("attendanceReport.subject")}</dt><dd dir="auto">{item.subjectName}{item.subjectCode ? ` (${item.subjectCode})` : ""}</dd></div>
                        <div><dt>{t("attendanceReport.sessionType")}</dt><dd dir="auto">{item.sessionTypeName || t("attendanceReport.notAvailable")}</dd></div>
                        <div><dt>{t("attendanceReport.sessionStatus")}</dt><dd>{item.sessionStatus === "cancelled" ? t("attendanceReport.cancelled") : t("attendanceReport.scheduled")}</dd></div>
                      </dl>
                    </article>
                  </li>
                ))}
              </ul>
              </>
            )}
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
              <span aria-live="polite" className="text-xs text-slate-500">
                {t("attendanceReport.page", { page: reportPage + 1 })}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={reportPage === 0}
                  onClick={() => setReportPage((page) => Math.max(0, page - 1))}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm disabled:opacity-40"
                >
                  {t("attendanceReport.previous")}
                </button>
                <button
                  type="button"
                  disabled={!report.data.hasMore || (reportPage + 1) * PAGE_SIZE > MAX_OFFSET}
                  onClick={() => setReportPage((page) => page + 1)}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm disabled:opacity-40"
                >
                  {t("attendanceReport.next")}
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function MetricCard({ label, value, prominent = false }: { label: string; value: string | number; prominent?: boolean }): React.JSX.Element {
  return (
    <div className={`own-report-metric${prominent ? " is-prominent" : ""}`}>
      <p>{label}</p>
      <strong dir="auto">{value}</strong>
    </div>
  );
}
