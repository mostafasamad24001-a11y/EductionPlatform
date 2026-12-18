import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAssessmentGate } from "./assessment-gate";
import { useManagerAssessments, useDeleteAssessment } from "./use-assessment-management";
import { formatNumber } from "@/features/localization/formatters";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { SegmentedControl } from "@/features/academic-ui/SegmentedControl";

function StatusBadge({ value }: { value: string }) {
  const { t } = useTranslation("assessments");
  const styles: Record<string, string> = {
    draft: "bg-yellow-100 text-yellow-800",
    published: "bg-green-100 text-green-800",
    archived: "bg-gray-100 text-gray-600",
  };
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${styles[value] ?? "bg-gray-100"}`}>
      {value === "draft" || value === "published" || value === "archived"
        ? t(`status.${value}`)
        : value}
    </span>
  );
}

export function AssessmentManagementPage() {
  const { t } = useTranslation("assessments");
  useAssessmentGate();
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [offset, setOffset] = useState(0);
  const query = useManagerAssessments({ status: status as "draft" | "published" | "archived" | undefined, limit: 20, offset });
  const deleteMutation = useDeleteAssessment();
  const items = query.data
    ? "assessments" in query.data && Array.isArray(query.data.assessments)
      ? query.data.assessments
      : "rows" in query.data && Array.isArray(query.data.rows)
        ? query.data.rows
        : null
    : null;

  const handleDelete = (id: string, title: string) => {
    if (window.confirm(t("management.deleteConfirm", { title }))) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="campus-page assessments-page">
      <AcademicPageHero icon="assessments" title={t("management.title")} description={t("management.description")}
        action={<Link to="/assessments/manage/new" className="hero-action-button">{t("management.create")}</Link>} />

      <div className="campus-filter-bar"><SegmentedControl
        label={t("management.filterByStatus")}
        value={status ?? ""}
        options={[
          { value: "", label: t("management.allStatuses") },
          { value: "draft", label: t("status.draft") },
          { value: "published", label: t("status.published") },
          { value: "archived", label: t("status.archived") },
        ]}
        onChange={(value) => {
          setStatus(value || undefined);
          setOffset(0);
        }}
      /></div>

      {query.isPending ? (
        <div className="work-card-list" aria-busy="true" aria-label={t("management.loading")}>
          {[0, 1, 2].map((item) => <div className="work-card-skeleton" key={item}><span /><div><i /><i /><i /></div></div>)}
        </div>
      ) : query.isError || !items ? (
        <div className="work-state work-state-error" role="alert">
          <span>{t("management.loadError")}</span>
          <button type="button" onClick={() => void query.refetch()}>{t("management.retry")}</button>
        </div>
      ) : items.length === 0 ? (
        <div role="status" className="work-state work-state-empty">
          <span className="empty-icon"><AcademicIcon name="assessments" size={23} /></span>
          <h2>{t("management.empty")}</h2>
        </div>
      ) : (
        <ul className="campus-record-list">
          {items.map((item) => {
            const hasSummaryShape = "subjectOffering" in item;
            const subjectName = hasSummaryShape
              ? item.subjectOffering.subject.name
              : item.subject_name;
            const cohortName = hasSummaryShape
              ? item.subjectOffering.cohort.name
              : item.cohort_name;
            const termName = hasSummaryShape
              ? item.subjectOffering.term.name
              : item.term_name;
            const attemptCount = hasSummaryShape
              ? item.attemptCount
              : item.attempt_count;
            const timeLimitMinutes = hasSummaryShape
              ? item.timeLimitMinutes
              : item.time_limit_minutes;

            return (
            <li key={item.id} className="campus-record academic-management-record min-w-0">
              <span className="academic-record-icon is-assessment"><AcademicIcon name="assessments" size={24} /></span>
              <div className="academic-record-content">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <Link className="campus-record-title" to={`/assessments/manage/${item.id}`}>
                    <span className="break-words" dir="auto">{item.title}</span>
                  </Link>
                  <p className="break-words text-sm text-gray-600">
                    <bdi dir="auto">{subjectName}</bdi> &middot; <bdi dir="auto">{cohortName}</bdi> &middot; <bdi dir="auto">{termName}</bdi>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <StatusBadge value={item.status} />
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id, item.title)}
                    aria-label={`${t("questions.delete")} ${item.title}`}
                    className="text-sm text-red-600 hover:underline"
                  >
                    {t("questions.delete")}
                  </button>
                </div>
              </div>
              <p className="mt-2 text-sm text-gray-500">
                {"availability" in item
                  ? t("management.listSummary", {
                      attempts: t("management.attempts", {
                        count: attemptCount,
                        formattedCount: formatNumber(attemptCount),
                      }),
                      availability: t(`availability.${item.availability}`),
                    })
                  : t("management.attempts", {
                      count: attemptCount,
                      formattedCount: formatNumber(attemptCount),
                    })}
                {timeLimitMinutes
                  ? ` · ${t("management.minutes", { count: formatNumber(timeLimitMinutes) })}`
                  : ""}
              </p>
              </div>
            </li>
            );
          })}
        </ul>
      )}

      <div className="campus-pagination">
        <button type="button" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 20))}>
          {t("studentList.previous")}
        </button>
        <button type="button" disabled={!query.data?.hasMore} onClick={() => setOffset(offset + 20)}>
          {t("studentList.next")}
        </button>
      </div>
    </div>
  );
}
