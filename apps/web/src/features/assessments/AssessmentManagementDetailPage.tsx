import { useParams, Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useManagerAssessmentDetail, usePatchAssessment } from "./use-assessment-management";
import { formatNumber } from "@/features/localization/formatters";

function StatusBadge({ value }: { value: string }) {
  const { t } = useTranslation("assessments");
  const styles: Record<string, string> = { draft: "bg-yellow-100 text-yellow-800", published: "bg-green-100 text-green-800", archived: "bg-gray-100 text-gray-600" };
  const label =
    value === "draft" || value === "published" || value === "archived"
      ? t(`status.${value}`)
      : value;
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${styles[value] ?? "bg-gray-100"}`}>{label}</span>;
}

export function AssessmentManagementDetailPage() {
  const { t } = useTranslation("assessments");
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const detail = useManagerAssessmentDetail(assessmentId!);
  const patchMutation = usePatchAssessment(assessmentId!);

  if (detail.isPending) return <p>{t("detail.loading")}</p>;
  if (detail.isError) return <p role="alert">{t("detail.loadError")}</p>;
  const a = detail.data.assessment;

  const handlePublish = () => patchMutation.mutate({ status: "published" });
  const handleArchive = () => patchMutation.mutate({ status: "archived" });

  return (
    <div className="campus-page assessment-detail">
      <div className="flex items-start justify-between">
        <div>
           <h1 dir="auto">{a.title}</h1>
          <p className="text-sm text-gray-600">
            <bdi dir="auto">{a.subjectOffering.subject.name}</bdi> &middot; <bdi dir="auto">{a.subjectOffering.cohort.name}</bdi> &middot; <bdi dir="auto">{a.subjectOffering.term.name}</bdi>
          </p>
        </div>
        <StatusBadge value={a.status} />
      </div>
      {a.instructions && <div dir="auto" className="campus-detail-surface text-sm whitespace-pre-wrap">{a.instructions}</div>}
      <div className="grid grid-cols-2 gap-4 text-sm text-gray-600">
        <div>{t("detail.maxAttempts", { count: formatNumber(a.maxAttempts) })}</div>
        <div>{t("detail.shuffle", { value: a.shuffleQuestions ? t("common.true") : t("common.false") })}</div>
        <div>{t("detail.timeLimit", { value: a.timeLimitMinutes ? t("detail.minutes", { count: formatNumber(a.timeLimitMinutes) }) : t("detail.noTimeLimit") })}</div>
        <div>{t("detail.attempts", { count: formatNumber(a.attemptCount) })}</div>
        <div>{t("detail.availability", { value: t(`availability.${a.availability}`) })}</div>
      </div>
      <div className="flex gap-3">
        <Link to={`/assessments/manage/${assessmentId}/edit`} className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300">{t("detail.edit")}</Link>
        <Link to={`/assessments/manage/${assessmentId}/questions`} className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300">{t("detail.questions")}</Link>
        <Link to={`/assessments/manage/${assessmentId}/attempts`} className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300">{t("detail.attemptsLink")}</Link>
        {a.status === "draft" && <button onClick={handlePublish} disabled={patchMutation.isPending} className="rounded bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700">{t("detail.publish")}</button>}
        {a.status === "published" && <button onClick={handleArchive} disabled={patchMutation.isPending} className="rounded bg-gray-600 px-3 py-1.5 text-sm text-white hover:bg-gray-700">{t("detail.archive")}</button>}
      </div>
      <Link to="/assessments/manage" className="text-blue-700 hover:underline text-sm">{t("detail.back")}</Link>
    </div>
  );
}
