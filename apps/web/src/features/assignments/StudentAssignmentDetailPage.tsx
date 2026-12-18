import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useStudentAssignment } from "./use-student-assignments";
import { AssignmentStatusBadge } from "./AssignmentStatusBadge";
import { SubmissionEditor } from "./SubmissionEditor";
import { formatInstitutionDateTime } from "./assignment-time";
import { useAssignmentGate } from "./assignment-gate";
export function StudentAssignmentDetailPage() { const { t } = useTranslation("assignments"); const gate = useAssignmentGate(); const { assignmentId = "" } = useParams(); const query = useStudentAssignment(assignmentId);
  if (query.isPending) return <p>{t("detail.loading")}</p>; if (query.isError || !query.data) return <p role="alert">{t("detail.loadError")}</p>;
  const { assignment, ownSubmission, institutionTimezone } = query.data;
   return <div className="campus-page assignment-detail"><Link to="/assignments"><span aria-hidden="true" className="directional-arrow">←</span>{" "}{t("student.title")}</Link><div className="campus-page-heading"><div><div className="flex items-center gap-2"><h1 dir="auto">{assignment.title}</h1><AssignmentStatusBadge value={assignment.availability} /></div>
     <p className="text-sm text-gray-600"><bdi dir="auto">{assignment.subjectOffering.subject.name}</bdi> · <bdi dir="auto">{assignment.subjectOffering.cohort.name}</bdi></p></div></div>
     <div dir="auto" className="campus-detail-surface whitespace-pre-wrap">{assignment.instructions ?? t("detail.noInstructions")}</div>
    <dl className="grid gap-2 text-sm sm:grid-cols-3"><div><dt>{t("detail.opens")}</dt><dd>{formatInstitutionDateTime(assignment.opensAt, institutionTimezone)}</dd></div><div><dt>{t("detail.due")}</dt><dd>{formatInstitutionDateTime(assignment.dueAt, institutionTimezone)}</dd></div><div><dt>{t("detail.closes")}</dt><dd>{formatInstitutionDateTime(assignment.closesAt, institutionTimezone)}</dd></div></dl>
    <SubmissionEditor key={`${gate.applicationUserId}:${gate.institutionMembershipId}:${gate.institutionId}:${assignmentId}`}
      assignmentId={assignmentId} submission={ownSubmission} canSubmit={assignment.canSubmit} />
  </div>; }
