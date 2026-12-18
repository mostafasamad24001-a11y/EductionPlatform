import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ChangeEvent } from "react";
import { useReportAssignments, useReportAssessments } from "./use-reports";
import type {
  NormalizedAssignmentQuery,
  NormalizedAssessmentQuery,
} from "./report-keys";
import type {
  ReportAssignmentV2Response,
  ReportAssessmentV2Response,
} from "@education-template/shared";
import { formatPoints, formatPercentage } from "../grades/grade-format";
import { formatDateTime, formatNumber } from "../localization/formatters";
import { ReportExportButton } from "./ReportExportButton";

export const PAGE_SIZE = 20;
export const MAX_OFFSET = 10_000;

const ASSIGNMENT_STATUS_KEYS = {
  draft: "assignment.status.draft",
  published: "assignment.status.published",
  archived: "assignment.status.archived",
} as const;

const ASSESSMENT_STATUS_KEYS = {
  draft: "assessment.status.draft",
  published: "assessment.status.published",
  archived: "assessment.status.archived",
} as const;

export function Pagination({
  page,
  hasMore,
  onPrev,
  onNext,
}: {
  page: number;
  hasMore: boolean;
  onPrev: () => void;
  onNext: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("reports");
  return (
    <nav aria-label={t("pagination.aria")} className="flex items-center gap-2">
      <button type="button" aria-label={t("pagination.previousAria")} disabled={page === 0} onClick={onPrev} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">{t("pagination.prev")}</button>
      <span aria-live="polite" className="text-sm text-gray-600">{t("pagination.page", { page: formatNumber(page + 1) })}</span>
      <button type="button" aria-label={t("pagination.nextAria")} disabled={!hasMore || (page + 1) * PAGE_SIZE > MAX_OFFSET} onClick={onNext} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">{t("pagination.next")}</button>
    </nav>
  );
}

export function SummaryCard({ label, value }: { label: string; value: string | number }): React.JSX.Element {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p dir="auto" className="mt-2 text-xl font-semibold text-gray-900">
        {typeof value === "number" ? formatNumber(value) : value}
      </p>
    </div>
  );
}

export function formatRate(rate: number | null): string {
  return rate == null
    ? "—"
    : `${formatNumber(rate, undefined, { maximumFractionDigits: 4 })}%`;
}

export function formatReportDate(value: string | null, timezone?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return formatDateTime(date, undefined, {
    ...(timezone ? { timeZone: timezone } : {}),
  });
}

export function AssignmentsReport({
  offeringId,
  canExportCsv,
}: {
  offeringId: string;
  canExportCsv: boolean;
}): React.JSX.Element {
  const { t } = useTranslation("reports");
  const [draft, setDraft] = useState({
    search: "",
    sortField: "studentName" as "studentName" | "rowId",
    sortDirection: "asc" as "asc" | "desc",
  });
  const [applied, setApplied] = useState(draft);
  const [page, setPage] = useState(0);
  const query: NormalizedAssignmentQuery = {
    search: applied.search,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
    sortField: applied.sortField,
    sortDirection: applied.sortDirection,
  };
  const { data, isLoading, isError, refetch } = useReportAssignments(offeringId, query);
  const items: ReportAssignmentV2Response["items"] = data?.items ?? [];
  const timezone = data?.effectiveContext.timezone;

  return (
    <div className="space-y-4">
      {canExportCsv && (
        <div className="flex justify-end">
          <ReportExportButton
            reportKey="assignments"
            subjectOfferingId={offeringId}
            filters={{
              search: query.search,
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
          <p className="text-sm text-gray-700">{t("context.timezone")} <span dir="ltr" className="font-medium">{timezone}</span></p>
        </section>
      )}
      <p className="text-sm text-gray-600">
        {t("assignment.note")}
      </p>
      {data?.summary && (
        <section aria-label={t("assignment.summary.title")} className="grid gap-3 sm:grid-cols-3">
          <SummaryCard label={t("assignment.summary.represented")} value={data.summary.assignmentsRepresented} />
          <SummaryCard label={t("assignment.summary.studentRows")} value={data.summary.assignmentStudentRows} />
          <SummaryCard label={t("assignment.summary.submissions")} value={data.summary.submissionRecords} />
        </section>
      )}
      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(draft);
          setPage(0);
        }}
      >
        <div className="w-full max-w-sm space-y-1">
          <label htmlFor="assignment-report-search" className="text-sm font-medium text-gray-700">{t("filter.searchStudentAssignment")}</label>
          <input id="assignment-report-search" type="search" dir="auto" maxLength={100} value={draft.search} onChange={(event: ChangeEvent<HTMLInputElement>) => setDraft((current) => ({ ...current, search: event.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="assignment-report-sort-field" className="text-sm font-medium text-gray-700">{t("filter.sortBy")}</label>
          <select id="assignment-report-sort-field" value={draft.sortField} onChange={(event) => setDraft((current) => ({ ...current, sortField: event.target.value as "studentName" | "rowId" }))} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="studentName">{t("filter.studentName")}</option>
            <option value="rowId">{t("filter.recordId")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="assignment-report-sort-direction" className="text-sm font-medium text-gray-700">{t("filter.sortDirection")}</label>
          <select id="assignment-report-sort-direction" value={draft.sortDirection} onChange={(event) => setDraft((current) => ({ ...current, sortDirection: event.target.value as "asc" | "desc" }))} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="asc">{t("filter.ascending")}</option>
            <option value="desc">{t("filter.descending")}</option>
          </select>
        </div>
        <button type="submit" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white">{t("filter.apply")}</button>
        <button type="button" onClick={() => { const cleared = { search: "", sortField: "studentName" as const, sortDirection: "asc" as const }; setDraft(cleared); setApplied(cleared); setPage(0); }} className="rounded-md border border-gray-300 px-4 py-2 text-sm">{t("filter.reset")}</button>
      </form>
      {isError && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{t("state.assignmentError")} <button type="button" className="underline" onClick={() => void refetch()}>{t("state.tryAgain")}</button></div>}
      {isLoading && <p role="status" aria-live="polite" className="text-sm text-gray-500">{t("state.assignmentLoading")}</p>}
      {!isLoading && !isError && items.length === 0 && <p role="status" className="text-sm text-gray-500">{t("state.noAssignments")}</p>}
      {!isLoading && items.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table tabIndex={0} aria-label={t("assignment.table.aria")} className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assignment.table.assignment")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assignment.table.student")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assignment.table.due")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assignment.table.submissionRecord")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assignment.table.submitted")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assignment.table.timing")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((item) => (
                <tr key={item.rowId}>
                  <th scope="row" dir="auto" className="px-4 py-2 text-start font-medium">
                    {item.assignmentTitle}
                    <span className="ms-2 text-xs font-normal text-gray-500">{t(ASSIGNMENT_STATUS_KEYS[item.assignmentStatus])}</span>
                  </th>
                  <td dir="auto" className="px-4 py-2">{item.studentName ?? "—"}</td>
                  <td dir="auto" className="px-4 py-2">{formatReportDate(item.dueAt, timezone)}</td>
                  <td className="px-4 py-2">{item.submissionRecorded ? t("assignment.record.exists") : t("assignment.record.none")}</td>
                  <td dir="auto" className="px-4 py-2">{formatReportDate(item.submittedAt, timezone)}</td>
                  <td className="px-4 py-2">
                    {item.isLate === null ? "—" : item.isLate ? t("assignment.timing.late") : item.dueAt ? t("assignment.timing.notLate") : t("assignment.timing.noDueDate")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} hasMore={data?.hasMore ?? false} onPrev={() => setPage((current) => Math.max(0, current - 1))} onNext={() => setPage((current) => current + 1)} />
    </div>
  );
}

export function AssessmentsReport({
  offeringId,
  canExportCsv,
}: {
  offeringId: string;
  canExportCsv: boolean;
}): React.JSX.Element {
  const { t } = useTranslation("reports");
  const [draft, setDraft] = useState({
    search: "",
    attemptStatus: "" as "" | "in_progress" | "submitted",
    sortField: "studentName" as "studentName" | "rowId",
    sortDirection: "asc" as "asc" | "desc",
  });
  const [applied, setApplied] = useState(draft);
  const [page, setPage] = useState(0);
  const query: NormalizedAssessmentQuery = {
    search: applied.search,
    attemptStatus: applied.attemptStatus || undefined,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
    sortField: applied.sortField,
    sortDirection: applied.sortDirection,
  };
  const { data, isLoading, isError, refetch } = useReportAssessments(offeringId, query);
  const items: ReportAssessmentV2Response["items"] = data?.items ?? [];
  const timezone = data?.effectiveContext.timezone;

  return (
    <div className="space-y-4">
      {canExportCsv && (
        <div className="flex justify-end">
          <ReportExportButton
            reportKey="assessments"
            subjectOfferingId={offeringId}
            filters={{
              search: query.search,
              attemptStatus: query.attemptStatus,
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
          <p className="text-sm text-gray-700">{t("context.timezone")} <span dir="ltr" className="font-medium">{timezone}</span></p>
        </section>
      )}
      <p className="text-sm text-gray-600">
        {t("assessment.note")}
      </p>
      {data?.summary && (
        <section aria-label={t("assessment.summary.title")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label={t("assessment.summary.represented")} value={data.summary.assessments} />
          <SummaryCard label={t("assessment.summary.attempts")} value={data.summary.attempts} />
          <SummaryCard label={t("assessment.summary.inProgress")} value={data.summary.attemptStatuses.inProgress} />
          <SummaryCard label={t("assessment.summary.submitted")} value={data.summary.attemptStatuses.submitted} />
        </section>
      )}
      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(draft);
          setPage(0);
        }}
      >
        <div className="w-full max-w-sm space-y-1">
          <label htmlFor="assessment-report-search" className="text-sm font-medium text-gray-700">{t("filter.searchStudentAssessment")}</label>
          <input id="assessment-report-search" type="search" dir="auto" maxLength={100} value={draft.search} onChange={(event: ChangeEvent<HTMLInputElement>) => setDraft((current) => ({ ...current, search: event.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="assessment-report-status" className="text-sm font-medium text-gray-700">{t("assessment.filter.status")}</label>
          <select id="assessment-report-status" value={draft.attemptStatus} onChange={(event) => setDraft((current) => ({ ...current, attemptStatus: event.target.value as "" | "in_progress" | "submitted" }))} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="">{t("assessment.filter.allStatuses")}</option>
            <option value="in_progress">{t("assessment.status.in_progress")}</option>
            <option value="submitted">{t("assessment.status.submitted")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="assessment-report-sort-field" className="text-sm font-medium text-gray-700">{t("filter.sortBy")}</label>
          <select id="assessment-report-sort-field" value={draft.sortField} onChange={(event) => setDraft((current) => ({ ...current, sortField: event.target.value as "studentName" | "rowId" }))} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="studentName">{t("filter.studentName")}</option>
            <option value="rowId">{t("filter.attemptId")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="assessment-report-sort-direction" className="text-sm font-medium text-gray-700">{t("filter.sortDirection")}</label>
          <select id="assessment-report-sort-direction" value={draft.sortDirection} onChange={(event) => setDraft((current) => ({ ...current, sortDirection: event.target.value as "asc" | "desc" }))} className="rounded-md border border-gray-300 px-3 py-2 text-sm">
            <option value="asc">{t("filter.ascending")}</option>
            <option value="desc">{t("filter.descending")}</option>
          </select>
        </div>
        <button type="submit" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white">{t("filter.apply")}</button>
        <button type="button" onClick={() => { const cleared = { search: "", attemptStatus: "" as const, sortField: "studentName" as const, sortDirection: "asc" as const }; setDraft(cleared); setApplied(cleared); setPage(0); }} className="rounded-md border border-gray-300 px-4 py-2 text-sm">{t("filter.reset")}</button>
      </form>
      {isError && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{t("state.assessmentError")} <button type="button" className="underline" onClick={() => void refetch()}>{t("state.tryAgain")}</button></div>}
      {isLoading && <p role="status" aria-live="polite" className="text-sm text-gray-500">{t("state.assessmentLoading")}</p>}
      {!isLoading && !isError && items.length === 0 && <p role="status" className="text-sm text-gray-500">{t("state.noAssessments")}</p>}
      {!isLoading && items.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table tabIndex={0} aria-label={t("assessment.table.aria")} className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assessment.table.assessment")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assessment.table.student")}</th>
                <th scope="col" className="px-4 py-2 text-center font-medium text-gray-700">{t("assessment.table.attempt")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assessment.table.status")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assessment.table.started")}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">{t("assessment.table.submitted")}</th>
                <th scope="col" dir="ltr" className="px-4 py-2 text-end font-medium text-gray-700">{t("assessment.table.storedScore")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((item) => (
                <tr key={item.rowId}>
                  <th scope="row" dir="auto" className="px-4 py-2 text-start font-medium">
                    {item.assessmentTitle}
                    <span className="ms-2 text-xs font-normal text-gray-500">{t(ASSESSMENT_STATUS_KEYS[item.assessmentStatus])}</span>
                  </th>
                  <td dir="auto" className="px-4 py-2">{item.studentName ?? "—"}</td>
                  <td dir="ltr" className="px-4 py-2 text-center">{formatNumber(item.attemptNumber)}</td>
                  <td className="px-4 py-2">{t(item.status === "in_progress" ? "assessment.status.in_progress" : "assessment.status.submitted")}</td>
                  <td dir="auto" className="px-4 py-2">{formatReportDate(item.startedAt, timezone)}</td>
                  <td dir="auto" className="px-4 py-2">{formatReportDate(item.submittedAt, timezone)}</td>
                  <td dir="ltr" className="px-4 py-2 text-end">
                    {item.score === null || item.maxScore === null
                      ? "—"
                      : <>{formatPoints(item.score)}/{formatPoints(item.maxScore)} <span className="text-xs text-gray-500">({formatPercentage(item.percentage)})</span></>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} hasMore={data?.hasMore ?? false} onPrev={() => setPage((current) => Math.max(0, current - 1))} onNext={() => setPage((current) => current + 1)} />
    </div>
  );
}
