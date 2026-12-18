import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { StudentAssignmentSummary } from "@education-template/shared";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AssignmentStatusBadge } from "./AssignmentStatusBadge";
import { formatInstitutionDateTime } from "./assignment-time";

export function AssignmentCard({
  assignment,
  institutionTimezone,
}: {
  assignment: StudentAssignmentSummary;
  institutionTimezone: string;
}): React.JSX.Element {
  const { t } = useTranslation("assignments");
  const submissionLabel = assignment.ownSubmission
    ? assignment.ownSubmission.isLate ? t("student.submittedLate") : t("student.submitted")
    : t("student.notSubmitted");
  const dateValue = assignment.availability === "not_open"
    ? assignment.opensAt
    : assignment.dueAt ?? assignment.closesAt;
  const dateLabel = assignment.availability === "not_open"
    ? t("student.opens")
    : assignment.dueAt
      ? t("student.dueLabel")
      : t("student.closes");
  return (
    <article className="work-card assignment-card">
      <span className="work-card-icon assignment-icon"><AcademicIcon name="assignments" size={22} /></span>
      <div className="work-card-main">
        <div className="work-card-heading">
          <h2><Link to={`/assignments/${assignment.id}`} dir="auto">{assignment.title}</Link></h2>
          <AssignmentStatusBadge value={assignment.availability} />
        </div>
        <p className="work-card-context">
          <bdi dir="auto">{assignment.subjectOffering.subject.name}</bdi>
          <span aria-hidden="true">·</span>
          <bdi dir="auto">{assignment.subjectOffering.cohort.name}</bdi>
          <span aria-hidden="true">·</span>
          <bdi dir="auto">{assignment.subjectOffering.term.name}</bdi>
        </p>
        <div className="work-card-facts">
          <span>
            <AcademicIcon name="clock" size={16} />
            {dateValue
              ? t("student.due", { date: formatInstitutionDateTime(dateValue, institutionTimezone), label: dateLabel })
              : t("student.noDueDate")}
          </span>
          <span className={assignment.ownSubmission ? "fact-success" : "fact-pending"}>
            <AcademicIcon name={assignment.ownSubmission ? "check" : "file"} size={16} />{submissionLabel}
          </span>
        </div>
      </div>
      <Link className="work-card-open" to={`/assignments/${assignment.id}`}>
        <span>{t("student.openAssignment")}</span>
        <AcademicIcon name="calendar" size={17} />
      </Link>
    </article>
  );
}
