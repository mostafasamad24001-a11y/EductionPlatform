import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAssessmentGate } from "./assessment-gate";
import { useStudentAssessments } from "./use-student-assessments";
import { AssessmentCard } from "./AssessmentCard";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { SegmentedControl } from "@/features/academic-ui/SegmentedControl";

export function AssessmentsPage(): React.JSX.Element {
  const { t } = useTranslation("assessments");
  const gate = useAssessmentGate();
  const [status, setStatus] = useState<"published" | "archived">("published");
  const [offset, setOffset] = useState(0);
  const query = useStudentAssessments({ status, limit: 20, offset });

  return (
    <div className="campus-page work-list-page">
      <AcademicPageHero
        icon="assessments"
        title={t("studentList.title")}
        description={t("studentList.description")}
        action={gate.canManage ? <Link className="hero-action-button" to="/assessments/manage">{t("studentList.manage")}</Link> : undefined}
      />
      <div className="work-list-toolbar">
        <div className="work-list-intro">
          <span className="work-list-overline">{t("studentList.statusLabel")}</span>
          <p>{status === "published" ? t("studentList.current") : t("studentList.archived")}</p>
        </div>
        <SegmentedControl
          label={t("studentList.statusLabel")}
          value={status}
          options={[
            { value: "published", label: t("studentList.current") },
            { value: "archived", label: t("studentList.archived") },
          ]}
          onChange={(nextStatus) => {
            setStatus(nextStatus);
            setOffset(0);
          }}
        />
      </div>

      {query.isPending ? (
        <div className="work-card-list" aria-busy="true" aria-label={t("studentList.loading")}>
          {[0, 1, 2].map((item) => <div className="work-card-skeleton" key={item}><span /><div><i /><i /><i /></div></div>)}
        </div>
      ) : query.isError ? (
        <div className="work-state work-state-error" role="alert">
          <span>{t("studentList.loadError")}</span>
          <button type="button" onClick={() => void query.refetch()}>{t("studentList.retry")}</button>
        </div>
      ) : query.data?.assessments.length ? (
        <div className="work-card-list">
          {[...query.data.assessments]
            .sort((left, right) => {
              const rank = { open: 0, not_open: 1, closed: 2, archived: 3 };
              return rank[left.availability] - rank[right.availability];
            })
            .map((assessment) => (
              <AssessmentCard
                key={assessment.id}
                assessment={assessment}
                institutionTimezone={query.data.institutionTimezone}
              />
            ))}
        </div>
      ) : (
        <div className="work-state work-state-empty">
          <span className="empty-icon"><AcademicIcon name="assessments" size={24} /></span>
          <h2>{t("studentList.empty")}</h2>
          <p>{t("studentList.description")}</p>
        </div>
      )}

      <nav className="work-pagination" aria-label={t("studentList.title")}>
        <button type="button" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 20))}>{t("studentList.previous")}</button>
        <button type="button" disabled={!query.data?.hasMore} onClick={() => setOffset(offset + 20)}>{t("studentList.next")}</button>
      </nav>
    </div>
  );
}
