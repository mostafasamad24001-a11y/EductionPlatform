import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { StudentGradesOfferingSummary } from "@education-template/shared";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { formatPercentage, formatPoints } from "./grade-format";

export function GradeOfferingCard({ offering }: { offering: StudentGradesOfferingSummary }): React.JSX.Element {
  const { t } = useTranslation("grades");
  const enrollmentLabel = offering.enrollmentStatus === "active"
    ? t("status.active")
    : offering.enrollmentStatus === "completed"
      ? t("status.completed")
      : t("status.withdrawn");
  const overall = offering.overall;
  return (
    <article className="grade-offering-card">
      <div className="grade-offering-heading">
        <span className="grade-offering-icon"><AcademicIcon name="grades" size={23} /></span>
        <div>
          <span className="grade-offering-eyebrow">{t("student.offering")}</span>
          <h2><Link to={`/grades/${offering.subjectOfferingId}`} dir="auto">{offering.subjectName}</Link></h2>
          <p className="grade-offering-period" dir="auto">{offering.academicYear.name} · {offering.term.name}</p>
        </div>
        <span className={`grade-enrollment-state${offering.enrollmentStatus === "active" ? " is-active" : ""}`}>
          <span className="grade-state-dot" />{enrollmentLabel}
          {offering.enrollmentStatus !== "active" ? ` · ${t("student.archived")}` : ""}
        </span>
      </div>
      {overall ? (
        <div className="grade-summary">
          <div className="grade-points-block">
            <span>{t("student.releasedOverall")}</span>
            <strong>{formatPoints(overall.earnedPoints)}<i>/</i>{formatPoints(overall.maxPoints)}</strong>
          </div>
          <div className="grade-percentage-block">
            <strong>{formatPercentage(overall.percentage)}</strong>
            <progress value={overall.percentage} max={100} aria-label={t("student.overallPercentage")} />
          </div>
        </div>
      ) : (
        <div className="grade-summary-empty"><AcademicIcon name="file" size={18} />{t("student.noReleasedSummary")}</div>
      )}
      <Link className="grade-offering-link" to={`/grades/${offering.subjectOfferingId}`}>
        <span>{t("student.openOffering")}</span>
        <AcademicIcon name="back" size={17} />
      </Link>
    </article>
  );
}
