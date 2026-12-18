import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { StudentAssessmentSummary } from "@education-template/shared";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { formatNumber } from "@/features/localization/formatters";

export function AssessmentCard({
  assessment,
  institutionTimezone,
}: {
  assessment: StudentAssessmentSummary;
  institutionTimezone: string;
}): React.JSX.Element {
  const { t, i18n } = useTranslation("assessments");
  const stateLabel = t(`availability.${assessment.availability}`);
  const tone = assessment.availability === "open"
    ? "work-status-open"
    : assessment.availability === "not_open"
      ? "work-status-upcoming"
      : "work-status-neutral";
  const dateValue = assessment.availability === "not_open"
    ? assessment.opensAt
    : assessment.dueAt ?? assessment.closesAt;
  const dateLabel = assessment.availability === "not_open"
    ? t("studentList.opens")
    : assessment.dueAt
      ? t("studentList.due")
      : t("studentList.closes");
  const actionLabel = assessment.hasInProgressAttempt
    ? t("studentList.resumeAssessment")
    : assessment.canStart
      ? t("studentList.startAssessment")
      : t("studentList.viewDetails");
  return (
    <article className={`work-card assessment-card${assessment.availability === "open" ? " assessment-card-priority" : ""}`}>
      <span className="work-card-icon assessment-icon"><AcademicIcon name="assessments" size={22} /></span>
      <div className="work-card-main">
        <div className="work-card-heading">
          <h2><Link to={`/assessments/${assessment.id}`} dir="auto">{assessment.title}</Link></h2>
          <span className={`work-status ${tone}`}><span className="work-status-dot" />{stateLabel}</span>
        </div>
        <p className="work-card-context">
          <bdi dir="auto">{assessment.subjectOffering.subject.name}</bdi>
          <span aria-hidden="true">·</span>
          <bdi dir="auto">{assessment.subjectOffering.cohort.name}</bdi>
          <span aria-hidden="true">·</span>
          <bdi dir="auto">{assessment.subjectOffering.term.name}</bdi>
        </p>
        <div className="work-card-facts">
          <span><AcademicIcon name="assessments" size={16} />{t("studentList.attempts", {
            used: formatNumber(assessment.attemptsUsed),
            max: formatNumber(assessment.maxAttempts),
          })}</span>
          {assessment.timeLimitMinutes ? (
            <span><AcademicIcon name="clock" size={16} />{t("studentList.minutesLimit", { count: formatNumber(assessment.timeLimitMinutes) })}</span>
          ) : null}
          {dateValue ? (
            <span>
              <AcademicIcon name="calendar" size={16} />
              <span>{dateLabel}</span>
              <time dateTime={dateValue} dir="auto">
                {new Intl.DateTimeFormat(i18n.resolvedLanguage, {
                  timeZone: institutionTimezone,
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(dateValue))}
              </time>
            </span>
          ) : null}
        </div>
      </div>
      <Link className="work-card-open" to={`/assessments/${assessment.id}`}>
        <span>{actionLabel}</span>
        <AcademicIcon name={assessment.canStart ? "forward" : "calendar"} size={17} />
      </Link>
    </article>
  );
}
