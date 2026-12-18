import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link } from "react-router";
import { useAssessmentRoster } from "./use-assessment-management";
import { formatNumber } from "@/features/localization/formatters";

export function AttemptRosterPage() {
  const { t } = useTranslation("assessments");
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const [offset, setOffset] = useState(0);
  const roster = useAssessmentRoster(assessmentId!);

  if (roster.isPending) return <p>{t("attemptRoster.loading")}</p>;
  if (roster.isError) return <p role="alert">{t("attemptRoster.loadError")}</p>;

  const entries = roster.data?.entries ?? [];

  return (
    <div className="campus-page assessment-detail">
      <h1 className="text-2xl font-bold">{t("attemptRoster.title")}</h1>
      {entries.length === 0 ? (
        <p className="text-gray-500">{t("attemptRoster.empty")}</p>
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => (
            <li key={e.attempt.id} className="rounded border bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <Link to={`/assessments/manage/${assessmentId}/attempts/${e.attempt.id}`} className="font-medium text-blue-700 hover:underline">
                    {e.studentIdentity.displayName ?? t("detail.unknown")}
                  </Link>
                  <p className="text-xs text-gray-500">{t("attemptRoster.attemptNumber", { number: formatNumber(e.attempt.attemptNumber) })}</p>
                </div>
                <div dir="ltr" className="text-end text-sm">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${e.attempt.status === "submitted" ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>
                    {e.attempt.status === "submitted" ? t("attemptStatus.submitted") : t("attemptStatus.in_progress")}
                  </span>
                  {e.attempt.status === "submitted" && (
                    <p className="mt-1 text-gray-600">{t("attemptRoster.score", {
                      score: e.attempt.score == null ? "—" : formatNumber(Number(e.attempt.score)),
                      maxScore: e.attempt.maxScore == null ? "—" : formatNumber(Number(e.attempt.maxScore)),
                      percentage: e.attempt.percentage == null ? "—" : formatNumber(Number(e.attempt.percentage)),
                    })}</p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-3">
        <button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>{t("attemptRoster.previous")}</button>
        <button disabled={!roster.data?.hasMore} onClick={() => setOffset(offset + 50)}>{t("attemptRoster.next")}</button>
      </div>
      <Link to={`/assessments/manage/${assessmentId}`} className="text-blue-700 hover:underline text-sm">{t("attemptRoster.backToAssessment")}</Link>
    </div>
  );
}
