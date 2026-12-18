import { useParams, Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useStudentGradebook } from "./use-student-grades";
import { OverallSummary, formatPoints, formatPercentage } from "./grade-format";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";

export function GradebookPage(): React.JSX.Element {
  const { t } = useTranslation("grades");
  const { subjectOfferingId } = useParams<{ subjectOfferingId: string }>();
  const query = useStudentGradebook(subjectOfferingId!);

  if (query.isPending) return <div className="campus-page"><div className="gradebook-loading-skeleton" aria-busy="true" aria-label={t("gradebook.loading")} /></div>;
  if (query.isError) return <div className="work-state work-state-error" role="alert"><span>{t("gradebook.loadError")}</span><button type="button" onClick={() => void query.refetch()}>{t("gradebook.retry")}</button></div>;

  const gb = query.data;
  return (
    <div className="campus-page gradebook-detail-page">
      <AcademicPageHero icon="grades" title={gb.subjectName} description={t(`status.${gb.enrollmentStatus}`)} />
      <OverallSummary overall={gb.overall} />
      {gb.items.length === 0 ? (
        <div className="work-state work-state-empty"><span className="empty-icon"><AcademicIcon name="grades" size={24} /></span><h2>{t("gradebook.noReleasedResults")}</h2></div>
      ) : (
        <ul className="grade-result-list">
          {gb.items.map((item) => (
            <li key={item.gradeItemId} className="grade-result-item">
              <div className="grade-result-heading">
                <span className="grade-result-icon"><AcademicIcon name={item.sourceType === "assessment" ? "assessments" : "grades"} size={20} /></span>
                <span dir="auto" className="grade-result-name">{item.name}</span>
                <span className={`grade-enrollment-state${item.status === "released" ? " is-active" : ""}`}>
                  <span className="grade-state-dot" />{t(`item.${item.status}`)}
                </span>
              </div>
              <p className="grade-result-points">
                {formatPoints(item.points)}
                <span> / {formatPoints(item.maxPoints)}</span>
                <span className="grade-result-divider">·</span>
                <strong>{formatPercentage(item.percentage)}</strong>
              </p>
              {item.feedback ? <p className="grade-result-feedback" dir="auto">{item.feedback}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <Link to="/grades" className="gradebook-back-link">
        <AcademicIcon name="back" size={17} />{t("gradebook.backToGrades")}
      </Link>
    </div>
  );
}
