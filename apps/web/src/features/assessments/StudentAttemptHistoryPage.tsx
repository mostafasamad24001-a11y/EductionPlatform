import { useParams, Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useAttemptHistory } from "./use-student-assessments";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { formatNumber } from "@/features/localization/formatters";

export function StudentAttemptHistoryPage() {
  const { t } = useTranslation("assessments");
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const { formatStamp } = useInstitutionDateFormatters();
  const history = useAttemptHistory(assessmentId!);

  if (history.isPending) return <p>{t("attemptHistory.loading")}</p>;
  if (history.isError) return <p role="alert">{t("attemptHistory.loadError")}</p>;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("attemptHistory.title")}</h1>
      {history.data!.attempts.length === 0 ? (
        <p className="text-gray-500">{t("attemptHistory.empty")}</p>
      ) : (
        <ul className="space-y-3">
          {history.data!.attempts.map((att) => (
            <li key={att.id} className="rounded border bg-white p-4">
              <div className="flex justify-between">
                <span className="font-medium">{t("attemptHistory.attemptNumber", { number: formatNumber(att.attemptNumber) })}</span>
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${att.status === "submitted" ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>
                  {att.status === "submitted" ? t("attemptStatus.submitted") : t("attemptStatus.in_progress")}
                </span>
              </div>
              {att.status === "submitted" && (
                <p className="mt-1 text-sm text-gray-600">
                  {t("attemptHistory.score", {
                    score: att.score == null ? "—" : formatNumber(Number(att.score)),
                    maxScore: att.maxScore == null ? "—" : formatNumber(Number(att.maxScore)),
                    percentage: att.percentage == null ? "—" : formatNumber(Number(att.percentage)),
                  })} — {t("attemptHistory.submittedAt", { date: formatStamp(att.submittedAt) })}
                </p>
              )}
              {att.status === "in_progress" && (
                <Link to={`/assessments/${assessmentId}/attempt/${att.id}`} className="mt-2 inline-block text-sm text-blue-700 hover:underline">
                  {t("attemptHistory.resume")}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      <Link to={`/assessments/${assessmentId}`} className="text-blue-700 hover:underline text-sm">{t("attemptHistory.backToAssessment")}</Link>
    </div>
  );
}
