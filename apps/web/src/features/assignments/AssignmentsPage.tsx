import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAssignmentGate } from "./assignment-gate";
import { useStudentAssignments } from "./use-student-assignments";
import { AssignmentCard } from "./AssignmentCard";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { SegmentedControl } from "@/features/academic-ui/SegmentedControl";

export function AssignmentsPage(): React.JSX.Element {
  const { t } = useTranslation("assignments");
  const gate = useAssignmentGate();
  const [status, setStatus] = useState<"published" | "archived">("published");
  const [submissionFilter, setSubmissionFilter] = useState<"all" | "pending" | "submitted" | "late">("all");
  const [offset, setOffset] = useState(0);
  const query = useStudentAssignments({ status, limit: 50, offset });
  const visibleAssignments = (query.data?.assignments ?? []).filter((assignment) => {
    if (submissionFilter === "pending") return !assignment.ownSubmission;
    if (submissionFilter === "submitted") return Boolean(assignment.ownSubmission && !assignment.ownSubmission.isLate);
    if (submissionFilter === "late") return assignment.availability === "late" || Boolean(assignment.ownSubmission?.isLate);
    return true;
  });

  return (
    <div className="campus-page work-list-page">
      <AcademicPageHero
        icon="assignments"
        title={t("student.title")}
        description={t("student.description")}
        action={gate.canManage ? <Link className="hero-action-button" to="/assignments/manage">{t("student.manage")}</Link> : undefined}
      />

      <div className="work-list-toolbar">
        <div className="work-list-intro">
          <span className="work-list-overline">{t("student.status")}</span>
          <p>{status === "published" ? t("student.current") : t("student.archived")}</p>
        </div>
        <SegmentedControl
          label={t("student.status")}
          value={status}
          options={[
            { value: "published", label: t("student.current") },
            { value: "archived", label: t("student.archived") },
          ]}
          onChange={(nextStatus) => {
            setStatus(nextStatus);
            setSubmissionFilter("all");
            setOffset(0);
          }}
        />
      </div>
      <div className="batch6-subfilters" role="group" aria-label={t("student.submissionFilter")}>
        {(["all", "pending", "submitted", "late"] as const).map((filter) => (
          <button
            key={filter}
            type="button"
            aria-pressed={submissionFilter === filter}
            onClick={() => setSubmissionFilter(filter)}
          >
            {t(`student.filter.${filter}`)}
          </button>
        ))}
      </div>

      {query.isPending ? (
        <div className="work-card-list" aria-busy="true" aria-label={t("student.loading")}>
          {[0, 1, 2].map((item) => <div className="work-card-skeleton" key={item}><span /><div><i /><i /><i /></div></div>)}
        </div>
      ) : query.isError ? (
        <div className="work-state work-state-error" role="alert">
          <span>{t("student.loadError")}</span>
          <button type="button" onClick={() => void query.refetch()}>{t("management.retry")}</button>
        </div>
      ) : query.data?.assignments.length && visibleAssignments.length ? (
        <div className="work-card-list">
          {visibleAssignments.map((item) => (
            <AssignmentCard
              key={item.id}
              assignment={item}
              institutionTimezone={query.data.institutionTimezone}
            />
          ))}
        </div>
      ) : query.data?.assignments.length ? (
        <div className="work-state work-state-empty batch6-filter-empty">
          <h2>{t("student.filteredEmpty")}</h2>
          <button type="button" onClick={() => setSubmissionFilter("all")}>{t("student.clearFilter")}</button>
        </div>
      ) : (
        <div className="work-state work-state-empty">
          <span className="empty-icon"><AcademicIcon name="assignments" size={24} /></span>
          <h2>{t("management.empty")}</h2>
          <p>{t("student.description")}</p>
        </div>
      )}

      <nav className="work-pagination" aria-label={t("management.title")}>
        <button type="button" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>{t("management.previous")}</button>
        <button type="button" disabled={!query.data?.hasMore} onClick={() => setOffset(offset + 50)}>{t("management.next")}</button>
      </nav>
    </div>
  );
}
