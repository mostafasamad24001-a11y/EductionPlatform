import { useState, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { ChangeEvent } from "react";
import {
  useReportCatalog,
  useReportOfferings,
  useReportAttendance,
  useReportGrades,
} from "./use-reports";
import type {
  NormalizedOfferingQuery,
  NormalizedAttendanceQuery,
  NormalizedGradeQuery,
} from "./report-keys";
import type { ReportCatalogResponse } from "@education-template/shared";
import { formatDateTime, formatNumber } from "../localization/formatters";
import { useReportGate } from "./report-gate";
import { formatPoints, formatPercentage } from "../grades/grade-format";
import { ReportExportButton } from "./ReportExportButton";
import {
  EmptyState,
  InlineErrorState,
  NoResultsState,
  SectionLoadingState,
} from "@/app/ux-states";
import {
  AssignmentsReport,
  AssessmentsReport,
  MAX_OFFSET,
  PAGE_SIZE,
  Pagination,
  SummaryCard,
  formatRate,
} from "./AssignmentAssessmentReports";
import "./reports-page.css";

type ReportTab = "attendance" | "grades" | "assignments" | "assessments";
type StaffReportCatalogItem = ReportCatalogResponse["reports"][number] & {
  key: ReportTab;
  audience: "staff";
};

const REPORT_TAB_LABEL_KEYS = {
  attendance: "tab.attendance",
  grades: "tab.grades",
  assignments: "tab.assignments",
  assessments: "tab.assessments",
} as const;

const ATTENDANCE_COUNT_LABEL_KEYS = {
  presentCount: "attendance.status.present",
  absentCount: "attendance.status.absent",
  lateCount: "attendance.status.late",
  excusedCount: "attendance.status.excused",
} as const;

const ATTENDANCE_DISTRIBUTION = [
  { key: "present", tone: "present" },
  { key: "absent", tone: "absent" },
  { key: "late", tone: "late" },
  { key: "excused", tone: "excused" },
  { key: "missing", tone: "missing" },
] as const;

const ATTENDANCE_RISK_LABEL_KEYS = {
  safe: "attendance.risk.safe",
  at_risk: "attendance.risk.at_risk",
  not_evaluable: "attendance.risk.not_evaluable",
} as const;

const OFFERING_STATUS_LABEL_KEYS = {
  active: "status.active",
  archived: "status.archived",
} as const;
function isStaffReport(
  report: ReportCatalogResponse["reports"][number],
): report is StaffReportCatalogItem {
  return report.audience === "staff" &&
    (report.key === "attendance" ||
      report.key === "grades" ||
      report.key === "assignments" ||
      report.key === "assessments");
}

function OfferingSelector({
  value,
  onSelect,
}: {
  value: string;
  onSelect: (id: string) => void;
}): React.JSX.Element {
  const { t } = useTranslation("reports");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const query: NormalizedOfferingQuery = { search, limit: PAGE_SIZE, offset: page * PAGE_SIZE };
  const { data, isLoading, isError, refetch } = useReportOfferings(query);
  const offerings = data?.offerings ?? [];
  const hasMore = data?.hasMore ?? false;

  return (
    <div className="space-y-2">
      <label htmlFor="report-offering-search" className="block text-sm font-medium text-gray-700">{t("filter.selectOffering")}</label>
      <input
        id="report-offering-search"
        type="text"
        dir="auto"
        maxLength={100}
        placeholder={t("filter.searchOffering")}
        value={search}
        onChange={(e: ChangeEvent<HTMLInputElement>) => { setSearch(e.target.value); setPage(0); }}
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
      />
      <div className="max-h-60 overflow-y-auto rounded-md border border-gray-200">
        {isError && (
          <div role="alert" className="px-3 py-2 text-sm text-red-700">
            {t("state.offeringsError")}
            <button type="button" className="ms-2 underline" onClick={() => void refetch()}>{t("state.tryAgain")}</button>
          </div>
        )}
        {isLoading && <p role="status" className="px-3 py-2 text-sm text-gray-500">{t("state.loading")}</p>}
        {!isLoading && !isError && offerings.length === 0 && (
          <p className="px-3 py-2 text-sm text-gray-500">{t("state.noOfferings")}</p>
        )}
        {offerings.map((o) => (
          <button
            key={o.subjectOfferingId}
            type="button"
            onClick={() => onSelect(o.subjectOfferingId)}
            aria-pressed={value === o.subjectOfferingId}
            className={`block w-full px-3 py-2 text-start text-sm hover:bg-gray-50 ${
              value === o.subjectOfferingId ? "bg-blue-50 text-blue-700" : ""
            }`}
          >
            <span dir="auto" className="font-medium">{o.subjectName}</span>
            <span dir="auto" className="ms-2 text-gray-500">({o.termName}{o.academicYearName ? `, ${o.academicYearName}` : ""})</span>
            <span className={`ms-2 text-xs ${o.offeringStatus === "active" ? "text-green-600" : "text-gray-400"}`}>
              {t(OFFERING_STATUS_LABEL_KEYS[o.offeringStatus])}
            </span>
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">{t("pagination.prev")}</button>
        <button type="button" aria-label={t("pagination.nextAria")} disabled={!hasMore || (page + 1) * PAGE_SIZE > MAX_OFFSET} onClick={() => setPage((p) => p + 1)} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">{t("pagination.next")}</button>
      </div>
    </div>
  );
}

interface AttendanceItem {
  rowId: string;
  studentName: string;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  totalRecorded: number;
  countableSessions: number;
  missingCount: number;
  attendanceRate: number | null;
  absenceRate: number | null;
  calculationState: "VALID" | "NO_COUNTABLE_SESSIONS" | "INCOMPLETE_DATA";
  currentRiskState: "safe" | "at_risk" | "not_evaluable";
}

function AttendanceReport({
  offeringId,
  canExportCsv,
}: {
  offeringId: string;
  canExportCsv: boolean;
}): React.JSX.Element {
  const { t } = useTranslation("reports");
  const [draft, setDraft] = useState<{
    search: string;
    dateFrom: string;
    dateTo: string;
    sortField: "studentName" | "rowId";
    sortDirection: "asc" | "desc";
  }>({ search: "", dateFrom: "", dateTo: "", sortField: "studentName", sortDirection: "asc" });
  const [applied, setApplied] = useState(draft);
  const [page, setPage] = useState(0);
  const invalidDateRange = Boolean(draft.dateFrom && draft.dateTo && draft.dateFrom > draft.dateTo);
  const query: NormalizedAttendanceQuery = {
    dateFrom: applied.dateFrom || undefined,
    dateTo: applied.dateTo || undefined,
    search: applied.search,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
    sortField: applied.sortField,
    sortDirection: applied.sortDirection,
  };
  const { data, isLoading, isError, refetch } = useReportAttendance(offeringId, query);
  const items: AttendanceItem[] = (data?.items ?? []) as AttendanceItem[];
  const clearFilters = (): void => {
    const cleared = {
      search: "",
      dateFrom: "",
      dateTo: "",
      sortField: "studentName" as const,
      sortDirection: "asc" as const,
    };
    setDraft(cleared);
    setApplied(cleared);
    setPage(0);
  };
  const hasFilteredNoResults =
    applied.search.trim().length > 0 ||
    Boolean(applied.dateFrom || applied.dateTo) ||
    page > 0;
  const attendanceSummary = data?.summary;

  return (
    <div className="space-y-4">
      {canExportCsv && (
        <div className="flex justify-end">
          <ReportExportButton
            reportKey="attendance"
            subjectOfferingId={offeringId}
            filters={{
              search: applied.search,
              dateFrom: query.dateFrom,
              dateTo: query.dateTo,
              sortField: query.sortField,
              sortDirection: query.sortDirection,
            }}
          />
        </div>
      )}
      {data?.effectiveContext && (
        <section aria-label={t("context.aria")} className="grid gap-2 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
          <p className="text-sm text-gray-700">{t("context.academicYear")} <span dir="auto" className="font-medium">{data.effectiveContext.academicYear.name}</span></p>
          <p className="text-sm text-gray-700">{t("context.term")} <span dir="auto" className="font-medium">{data.effectiveContext.term.name}</span></p>
          <p className="text-sm text-gray-700">{t("context.timezone")} <span dir="ltr" className="font-medium">{data.effectiveContext.timezone}</span></p>
        </section>
      )}
      {data?.summary && (
          <section aria-label={t("attendance.summary.title")} className="reports-insight-metrics">
          <SummaryCard label={t("attendance.summary.countableSessions")} value={data.summary.countableOfferingSessionCount} />
          <SummaryCard label={t("attendance.summary.eligibleSessions")} value={data.summary.eligibleStudentSessions} />
          <SummaryCard label={t("attendance.summary.attendanceRate")} value={formatRate(data.summary.attendanceRate)} />
          <SummaryCard label={t("attendance.summary.absenceRate")} value={formatRate(data.summary.absenceRate)} />
          <SummaryCard label={t("attendance.summary.eligibleStudents")} value={data.summary.eligibleStudentCount} />
          <SummaryCard label={t("attendance.summary.recordedStatuses")} value={data.summary.recordedStudentSessions} />
          <SummaryCard label={t("attendance.summary.missingRecords")} value={data.summary.statusCounts.missing} />
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{t("attendance.risk.title")}</p>
            <p className="mt-2 text-sm font-semibold text-gray-900">
              {t("attendance.risk.summary", {
                atRisk: formatNumber(data.summary.currentRisk.atRisk),
                safe: formatNumber(data.summary.currentRisk.safe),
                notEvaluable: formatNumber(data.summary.currentRisk.notEvaluable),
              })}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {t("attendance.risk.evaluated", {
                date: formatDateTime(new Date(data.summary.currentRisk.evaluatedAt), undefined, {
                  timeZone: data.effectiveContext.timezone,
                }),
              })}
            </p>
          </div>
        </section>
      )}
      {attendanceSummary && (() => {
        const distribution = ATTENDANCE_DISTRIBUTION.map(({ key, tone }) => ({
          key,
          tone,
          label: t(`attendance.status.${key}`),
          value: attendanceSummary.statusCounts[key],
        }));
        const total = distribution.reduce((sum, item) => sum + item.value, 0);

        const heading = (
          <div className="reports-distribution-heading">
            <div>
              <h3 id="attendance-distribution-title">
                {t("attendance.summary.distributionTitle")}
              </h3>
              <p>{t("attendance.summary.distributionDescription")}</p>
            </div>
          </div>
        );

        if (total === 0) {
          return (
            <section
              className="reports-attendance-distribution"
              aria-labelledby="attendance-distribution-title"
            >
              {heading}
              <p className="reports-distribution-empty">
                {t("attendance.summary.distributionEmpty")}
              </p>
            </section>
          );
        }

        return (
          <section
            className="reports-attendance-distribution"
            aria-labelledby="attendance-distribution-title"
          >
            {heading}
            <ul className="reports-distribution-list">
              {distribution.map((item) => {
                const percentage = Math.round((item.value / total) * 100);
                return (
                  <li
                    className="reports-distribution-item"
                    key={item.key}
                    data-tone={item.tone}
                  >
                    <div className="reports-distribution-copy">
                      <span>{item.label}</span>
                      <strong dir="auto">{formatNumber(item.value)}</strong>
                    </div>
                    <div
                      className="reports-distribution-track"
                      role="img"
                      aria-label={t("attendance.summary.distributionShare", {
                        label: item.label,
                        percentage: formatNumber(percentage),
                      })}
                    >
                      <span style={{ inlineSize: `${percentage}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })()}
      <form
        className="grid gap-3 rounded-lg border border-gray-200 p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (invalidDateRange) return;
          setApplied(draft);
          setPage(0);
        }}
      >
        <div className="space-y-1">
          <label htmlFor="attendance-search" className="text-sm font-medium text-gray-700">{t("filter.searchStudent")}</label>
          <input id="attendance-search" type="search" dir="auto" maxLength={100} value={draft.search} onChange={(e: ChangeEvent<HTMLInputElement>) => setDraft((current) => ({ ...current, search: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="attendance-date-from" className="text-sm font-medium text-gray-700">{t("filter.from")}</label>
          <input id="attendance-date-from" type="date" min={data?.effectiveContext?.term.startDate} max={data?.effectiveContext?.term.endDate} aria-invalid={invalidDateRange} value={draft.dateFrom} onChange={(e: ChangeEvent<HTMLInputElement>) => setDraft((current) => ({ ...current, dateFrom: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="attendance-date-to" className="text-sm font-medium text-gray-700">{t("filter.to")}</label>
          <input id="attendance-date-to" type="date" min={data?.effectiveContext?.term.startDate} max={data?.effectiveContext?.term.endDate} aria-invalid={invalidDateRange} value={draft.dateTo} onChange={(e: ChangeEvent<HTMLInputElement>) => setDraft((current) => ({ ...current, dateTo: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="attendance-sort-field" className="text-sm font-medium text-gray-700">{t("filter.sortBy")}</label>
          <select id="attendance-sort-field" value={draft.sortField} onChange={(e) => setDraft((current) => ({ ...current, sortField: e.target.value as "studentName" | "rowId" }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="studentName">{t("filter.studentName")}</option>
            <option value="rowId">{t("filter.recordId")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="attendance-sort-direction" className="text-sm font-medium text-gray-700">{t("filter.sortDirection")}</label>
          <select id="attendance-sort-direction" value={draft.sortDirection} onChange={(e) => setDraft((current) => ({ ...current, sortDirection: e.target.value as "asc" | "desc" }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="asc">{t("filter.ascending")}</option>
            <option value="desc">{t("filter.descending")}</option>
          </select>
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" disabled={invalidDateRange} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{t("filter.apply")}</button>
          <button type="button" onClick={clearFilters} className="rounded-md border border-gray-300 px-4 py-2 text-sm">{t("filter.reset")}</button>
        </div>
      </form>
      {invalidDateRange && <p role="alert" className="text-sm text-red-700">{t("attendance.filter.dateOrderError")}</p>}
      {isError && (
        <InlineErrorState
          title={t("state.attendanceError")}
          retryLabel={t("state.tryAgain")}
          onRetry={() => void refetch()}
        />
      )}
      {isLoading && <SectionLoadingState label={t("state.attendanceLoading")} />}
      {!isLoading && !isError && items.length === 0
        ? hasFilteredNoResults
          ? (
            <NoResultsState
              title={t("state.noMatchingAttendance")}
              description={t("state.noMatchingAttendanceDescription")}
              clearLabel={t("filter.reset")}
              onClear={clearFilters}
            />
          )
          : data?.summary?.eligibleStudentCount === 0
            ? (
              <EmptyState
                title={t("state.noEligibleAttendance")}
                description={t("state.noEligibleAttendanceDescription")}
              />
            )
            : <EmptyState title={t("state.noAttendance")} />
        : null}
      {!isLoading && items.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table tabIndex={0} aria-label={t("attendance.table.aria")} className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("attendance.table.student")}</th>
                {(["presentCount", "absentCount", "lateCount", "excusedCount"] as const).map((k) => (
                  <th key={k} scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t(ATTENDANCE_COUNT_LABEL_KEYS[k])}</th>
                ))}
                <th scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t("attendance.table.recorded")}</th>
                <th scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t("attendance.table.missing")}</th>
                <th scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t("attendance.table.attendance")}</th>
                <th scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t("attendance.table.absence")}</th>
                <th scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t("attendance.table.currentRisk")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((item) => (
                <tr key={item.rowId}>
                  <th scope="row" dir="auto" className="px-4 py-2 text-start font-medium">{item.studentName}</th>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatNumber(item.presentCount)}</td>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatNumber(item.absentCount)}</td>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatNumber(item.lateCount)}</td>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatNumber(item.excusedCount)}</td>
                  <td dir="ltr" className="px-4 py-2 text-center font-medium">{formatNumber(item.totalRecorded)}</td>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatNumber(item.missingCount)}</td>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatRate(item.attendanceRate)}</td>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatRate(item.absenceRate)}</td>
                  <td className="px-4 py-2 text-center">{t(ATTENDANCE_RISK_LABEL_KEYS[item.currentRiskState ?? "not_evaluable"])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} hasMore={data?.hasMore ?? false} onPrev={() => setPage((p) => Math.max(0, p - 1))} onNext={() => setPage((p) => p + 1)} />
    </div>
  );
}

function GradesReport({
  offeringId,
  canExportCsv,
}: {
  offeringId: string;
  canExportCsv: boolean;
}): React.JSX.Element {
  const { t } = useTranslation("reports");
  const [draft, setDraft] = useState<{
    search: string;
    sortField: "studentName" | "rowId";
    sortDirection: "asc" | "desc";
  }>({ search: "", sortField: "rowId", sortDirection: "asc" });
  const [applied, setApplied] = useState(draft);
  const [page, setPage] = useState(0);
  const query: NormalizedGradeQuery = {
    search: applied.search,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
    sortField: applied.sortField,
    sortDirection: applied.sortDirection,
  };
  const { data, isLoading, isError, refetch } = useReportGrades(offeringId, query);
  const items = data?.items ?? [];
  const clearFilters = (): void => {
    const cleared = {
      search: "",
      sortField: "rowId" as const,
      sortDirection: "asc" as const,
    };
    setDraft(cleared);
    setApplied(cleared);
    setPage(0);
  };
  const hasFilteredNoResults = applied.search.trim().length > 0 || page > 0;

  const allHeaders = (() => {
    const map = new Map<string, string>();
    for (const row of items) for (const gi of row.gradeItems) if (!map.has(gi.gradeItemId)) map.set(gi.gradeItemId, gi.gradeItemName);
    return Array.from(map.entries());
  })();

  return (
    <div className="space-y-4">
      {canExportCsv && (
        <div className="flex justify-end">
          <ReportExportButton
            reportKey="grades"
            subjectOfferingId={offeringId}
            filters={{
              search: applied.search,
              sortField: query.sortField,
              sortDirection: query.sortDirection,
            }}
          />
        </div>
      )}
      {data?.effectiveContext && (
        <section aria-label={t("context.aria")} className="grid gap-2 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
          <p className="text-sm text-gray-700">{t("context.academicYear")} <span dir="auto" className="font-medium">{data.effectiveContext.academicYear.name}</span></p>
          <p className="text-sm text-gray-700">{t("context.term")} <span dir="auto" className="font-medium">{data.effectiveContext.term.name}</span></p>
          <p className="text-sm text-gray-700">{t("context.timezone")} <span dir="ltr" className="font-medium">{data.effectiveContext.timezone}</span></p>
        </section>
      )}
      <p className="text-sm text-gray-600">
        {t("grades.note")}
      </p>
      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(draft);
          setPage(0);
        }}
      >
        <div className="w-full max-w-sm space-y-1">
          <label htmlFor="grade-search" className="text-sm font-medium text-gray-700">{t("filter.searchStudent")}</label>
          <input id="grade-search" type="search" dir="auto" maxLength={100} value={draft.search} onChange={(e: ChangeEvent<HTMLInputElement>) => setDraft((current) => ({ ...current, search: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="grade-sort-field" className="text-sm font-medium text-gray-700">{t("filter.sortBy")}</label>
          <select id="grade-sort-field" value={draft.sortField} onChange={(e) => setDraft((current) => ({ ...current, sortField: e.target.value as "studentName" | "rowId" }))} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="studentName">{t("filter.studentName")}</option>
            <option value="rowId">{t("filter.recordId")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="grade-sort-direction" className="text-sm font-medium text-gray-700">{t("filter.sortDirection")}</label>
          <select id="grade-sort-direction" value={draft.sortDirection} onChange={(e) => setDraft((current) => ({ ...current, sortDirection: e.target.value as "asc" | "desc" }))} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="asc">{t("filter.ascending")}</option>
            <option value="desc">{t("filter.descending")}</option>
          </select>
        </div>
        <button type="submit" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white">{t("filter.apply")}</button>
        <button type="button" onClick={clearFilters} className="rounded-md border border-gray-300 px-4 py-2 text-sm">{t("filter.reset")}</button>
      </form>
      {isError && (
        <InlineErrorState
          title={t("state.gradeError")}
          retryLabel={t("state.tryAgain")}
          onRetry={() => void refetch()}
        />
      )}
      {isLoading && <SectionLoadingState label={t("state.gradeLoading")} />}
      {!isLoading && !isError && items.length === 0
        ? hasFilteredNoResults
          ? (
            <NoResultsState
              title={t("state.noMatchingGrades")}
              description={t("state.noMatchingGradesDescription")}
              clearLabel={t("filter.reset")}
              onClear={clearFilters}
            />
          )
          : <EmptyState title={t("state.noGrades")} />
        : null}
      {!isLoading && items.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table tabIndex={0} aria-label={t("grades.table.aria")} className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("grades.table.student")}</th>
                {allHeaders.map(([id, name]) => <th key={id} dir="auto" scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{name}</th>)}
                <th scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t("grades.table.overall")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((row) => (
                <tr key={row.rowId}>
                  <th scope="row" dir="auto" className="px-4 py-2 whitespace-nowrap text-start font-medium">{row.studentName}</th>
                  {allHeaders.map(([id]) => {
                    const gi = row.gradeItems.find((g) => g.gradeItemId === id);
                    return (
                  <td
                        key={id}
                        dir="ltr"
                        aria-label={gi?.points == null ? t("grades.table.noGrade") : undefined}
                        className="px-4 py-2 text-center"
                      >
                        {gi ? (
                          <div>
                            <div className="font-medium">
                              {gi.points === null ? "—" : formatPoints(Number(gi.points))}
                              /{formatPoints(Number(gi.maxPoints))}
                            </div>
                            <div className="text-xs text-gray-500">
                              {formatPercentage(gi.percentage)}
                            </div>
                          </div>
                        ) : "—"}
                      </td>
                    );
                  })}
                  <td dir="ltr" className="px-4 py-2 text-center font-medium">
                    {row.overall ? (
                      <div>
                        <div>{formatPoints(row.overall.earnedPoints)}/{formatPoints(row.overall.maxPoints)}</div>
                        <div className="text-xs text-gray-500">{formatPercentage(row.overall.percentage)}</div>
                      </div>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} hasMore={data?.hasMore ?? false} onPrev={() => setPage((p) => Math.max(0, p - 1))} onNext={() => setPage((p) => p + 1)} />
    </div>
  );
}

export function ReportsPage(): React.JSX.Element {
  const { t } = useTranslation("reports");
  const gate = useReportGate();
  const catalogQuery = useReportCatalog();
  const availableReports = (catalogQuery.data?.reports ?? []).filter(isStaffReport);
  const [selectedOffering, setSelectedOffering] = useState("");
  const [tab, setTab] = useState<ReportTab>("attendance");
  const handleOfferingSelect = useCallback((id: string) => { setSelectedOffering(id); }, []);
  const scopeKey = [
    gate.applicationUserId,
    gate.institutionMembershipId,
    gate.institutionId,
    gate.persona,
  ].join(":");
  const activeTab = availableReports.some((report) => report.key === tab)
    ? tab
    : availableReports[0]?.key;
  const canExportCsv = (key: ReportTab) =>
    availableReports.some(
      (report) => report.key === key && report.allowedExportFormats.includes("csv"),
    );

  useEffect(() => {
    setSelectedOffering("");
    setTab("attendance");
  }, [scopeKey]);

  return (
    <div className="campus-page batch3-page batch3-reports campus-report-page mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="batch3-report-heading">
        <h1 className="text-2xl font-bold text-gray-900">{t("catalog.title")}</h1>
        <p className="mt-1 text-sm text-gray-600">{t("catalog.description")}</p>
      </header>
      {catalogQuery.isLoading && <p role="status" aria-live="polite" className="text-sm text-gray-600">{t("state.catalogLoading")}</p>}
      {catalogQuery.isError && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {t("state.catalogError")}
          <button type="button" className="ms-2 underline" onClick={() => void catalogQuery.refetch()}>{t("state.tryAgain")}</button>
        </div>
      )}
      {!catalogQuery.isLoading && !catalogQuery.isError && availableReports.length === 0 && (
        <p role="status" className="rounded-md border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">{t("state.catalogEmpty")}</p>
      )}
      {availableReports.length > 0 && (
        <>
          <div className="batch3-report-workspace">
            <OfferingSelector value={selectedOffering} onSelect={handleOfferingSelect} />
            <div className="batch3-report-results">
              <div role="tablist" aria-label={t("catalog.availableReports")} className="batch3-report-tabs flex flex-wrap gap-2 border-b border-gray-200">
                {availableReports.map((report) => (
                <button
                  key={report.key}
                  id={`report-tab-${report.key}`}
                  type="button"
                  role="tab"
                  tabIndex={activeTab === report.key ? 0 : -1}
                  aria-selected={activeTab === report.key}
                  aria-controls="report-panel"
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
                    event.preventDefault();
                    const currentIndex = availableReports.findIndex((item) => item.key === report.key);
                    const isRtl = document.documentElement.dir === "rtl";
                    const direction = event.key === "ArrowRight" ? (isRtl ? -1 : 1) : (isRtl ? 1 : -1);
                    const nextIndex = event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? availableReports.length - 1
                        : (currentIndex + direction + availableReports.length) % availableReports.length;
                    const nextReport = availableReports[nextIndex];
                    if (nextReport) {
                      setTab(nextReport.key);
                      document.getElementById(`report-tab-${nextReport.key}`)?.focus();
                    }
                  }}
                  onClick={() => setTab(report.key)}
                  className={`border-b-2 px-4 py-2 text-sm font-medium ${activeTab === report.key ? "border-blue-700 text-blue-800" : "border-transparent text-gray-600 hover:text-gray-900"}`}
                >
                    {t(REPORT_TAB_LABEL_KEYS[report.key])}
                  </button>
                ))}
              </div>
              <section id="report-panel" role="tabpanel" aria-labelledby={activeTab ? `report-tab-${activeTab}` : undefined} className="batch3-report-panel space-y-4">
                {!selectedOffering && <p className="rounded-md border border-dashed border-gray-300 p-4 text-sm text-gray-600">{t("state.selectOffering")}</p>}
                {selectedOffering && activeTab === "attendance" && <AttendanceReport key={selectedOffering} offeringId={selectedOffering} canExportCsv={canExportCsv("attendance")} />}
                {selectedOffering && activeTab === "grades" && <GradesReport key={selectedOffering} offeringId={selectedOffering} canExportCsv={canExportCsv("grades")} />}
                {selectedOffering && activeTab === "assignments" && <AssignmentsReport key={selectedOffering} offeringId={selectedOffering} canExportCsv={canExportCsv("assignments")} />}
                {selectedOffering && activeTab === "assessments" && <AssessmentsReport key={selectedOffering} offeringId={selectedOffering} canExportCsv={canExportCsv("assessments")} />}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
