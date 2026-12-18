import { useParams, Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useManagerAttemptDetail } from "./use-assessment-management";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { formatNumber } from "@/features/localization/formatters";

function formatOptionalScore(value: number | string | null | undefined): string {
  return value === null || value === undefined
    ? "—"
    : formatNumber(Number(value));
}

export function AttemptDetailPage() {
  const { t } = useTranslation("assessments");
  const { assessmentId, attemptId } = useParams<{ assessmentId: string; attemptId: string }>();
  const { formatStamp } = useInstitutionDateFormatters();
  const detail = useManagerAttemptDetail(assessmentId!, attemptId!);

  if (detail.isPending) return <p>{t("attemptDetail.loading")}</p>;
  if (detail.isError) return <p role="alert">{t("attemptDetail.loadError")}</p>;

  const d = detail.data!;
  const answers = d.answers ?? [];

  return (
    <div className="campus-page assessment-detail">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t("attemptDetail.title")}</h1>
          <p className="text-sm text-gray-600">
            {t("attemptDetail.student", { name: d.studentIdentity.displayName ?? t("detail.unknown") })} ·{" "}
            {t("attemptDetail.attemptNumber", { number: formatNumber(d.attempt.attemptNumber) })}
          </p>
        </div>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${d.attempt.status === "submitted" ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>
          {d.attempt.status === "submitted" ? t("attemptStatus.submitted") : t("attemptStatus.in_progress")}
        </span>
      </div>
      {d.attempt.status === "submitted" && (
        <div className="text-sm text-gray-600">
          {t("attemptDetail.score", {
            score: formatOptionalScore(d.attempt.score),
            maxScore: formatOptionalScore(d.attempt.maxScore),
            percentage: formatOptionalScore(d.attempt.percentage),
          })} — {t("attemptDetail.submittedAt", { date: formatStamp(d.attempt.submittedAt as string) })}
        </div>
      )}
      <div className="space-y-4">
        {answers.map((a, idx: number) => (
          <div key={a.question.id} className="rounded border bg-white p-4">
            <p className="font-medium"><bdi dir="ltr">{formatNumber(idx + 1)}.</bdi>{" "}<bdi dir="auto">{a.question.text}</bdi></p>
            <p className="mt-1 text-sm text-gray-600">
              {t("attemptDetail.questionType", {
                type: a.question.questionType === "single_choice"
                  ? t("questionTypes.singleChoice")
                  : a.question.questionType === "multiple_choice"
                    ? t("questionTypes.multipleChoice")
                    : t("questionTypes.trueFalse"),
              })} · {t("attemptDetail.points", { points: formatOptionalScore(a.points) })} ·{" "}
              {t("attemptDetail.earned", { points: formatOptionalScore(a.earnedPoints) })}
            </p>
            {a.question.questionType === "true_false" ? (
              <p className="mt-1 text-sm">
                {t("attemptDetail.studentAnswer", {
                  answer: a.studentAnswer?.booleanAnswer === true
                    ? t("common.true")
                    : a.studentAnswer?.booleanAnswer === false
                      ? t("common.false")
                      : "—",
                })}
              </p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {(a.question.choices ?? []).map((c) => {
                  const isSelected = (a.studentAnswer?.selectedChoiceIds ?? []).includes(c.id);
                  const isCorrectChoice = (a.correctAnswer?.correctChoiceIds ?? []).includes(c.id);
                  return (
                    <li key={c.id} className={isSelected ? "font-medium" : "text-gray-500"}>
                      {isSelected ? "\u25c9" : "\u25cb"} <bdi dir="auto">{c.text}</bdi>
                      {isCorrectChoice && " \u2713"}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
      <Link to={`/assessments/manage/${assessmentId}/attempts`} className="text-blue-700 hover:underline text-sm">{t("attemptDetail.backToRoster")}</Link>
    </div>
  );
}
