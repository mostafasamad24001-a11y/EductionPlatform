import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useGradeGate } from "./grade-gate";
import { useStudentGrades } from "./use-student-grades";
import { GradeOfferingCard } from "./GradeOfferingCard";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";

export function GradesPage(): React.JSX.Element {
  const { t } = useTranslation("grades");
  const gate = useGradeGate();
  const [offset, setOffset] = useState(0);
  const query = useStudentGrades({ limit: 20, offset });

  return (
    <div className="campus-page grades-overview">
      <AcademicPageHero
        icon="grades"
        title={t("student.title")}
        description={t("student.description")}
        action={gate.canManage
          ? <Link className="hero-action-button" to="/grades/manage">{t("student.manage")}</Link>
          : gate.canReadOwn
            ? <Link className="hero-action-button" to="/academic-record">{t("student.academicRecord")}</Link>
            : undefined}
      />
      {query.isPending ? (
        <div className="grade-offering-grid" aria-busy="true" aria-label={t("student.loading")}>
          {[0, 1, 2].map((item) => <div className="grade-offering-skeleton" key={item} />)}
        </div>
      ) : query.isError ? (
        <div className="work-state work-state-error" role="alert">
          <span>{t("student.loadError")}</span>
          <button type="button" onClick={() => void query.refetch()}>{t("student.retry")}</button>
        </div>
      ) : query.data?.offerings.length ? (
        <div className="grade-offering-grid">
          {query.data.offerings.map((offering) => <GradeOfferingCard key={offering.subjectOfferingId} offering={offering} />)}
        </div>
      ) : (
        <div className="work-state work-state-empty">
          <span className="empty-icon"><AcademicIcon name="grades" size={24} /></span>
          <h2>{t("student.empty")}</h2>
          <p>{t("gradebook.noReleasedResults")}</p>
        </div>
      )}
      <nav className="work-pagination" aria-label={t("student.title")}>
        <button type="button" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 20))}>{t("pagination.previous")}</button>
        <button type="button" disabled={!query.data?.hasMore} onClick={() => setOffset(offset + 20)}>{t("pagination.next")}</button>
      </nav>
    </div>
  );
}
