import { useNavigate, useParams, Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useAssessmentGate } from "./assessment-gate";
import { useStudentAssessmentDetail, useAttemptHistory } from "./use-student-assessments";
import { tenantApiClient } from "@/lib/tenant-request";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatNumber } from "@/features/localization/formatters";
import { useQueryClient } from "@tanstack/react-query";
import type { StudentAssessmentDetailResponse } from "@education-template/shared";
import { assessmentKeys } from "./assessment-keys";
import { subscribeAppLifecycle } from "@/lib/app-lifecycle";

export function StudentAssessmentDetailPage() {
  const { t } = useTranslation("assessments");
  const navigate = useNavigate();
  const gate = useAssessmentGate();
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const detail = useStudentAssessmentDetail(assessmentId!);
  const history = useAttemptHistory(assessmentId!);
  const queryClient = useQueryClient();
  const [starting, setStarting] = useState(false);
  const [checkingStartStatus, setCheckingStartStatus] = useState(false);
  const [startOutcomeUncertain, setStartOutcomeUncertain] = useState(false);
  const [startStatusMessage, setStartStatusMessage] = useState<string | null>(null);
  const startRequestInFlight = useRef(false);
  const statusCheckInFlight = useRef(false);
  const contextKey = [
    gate.applicationUserId ?? "",
    gate.institutionMembershipId ?? "",
    gate.institutionId ?? "",
    assessmentId ?? "",
  ].join(":");
  const currentContextKey = useRef(contextKey);
  currentContextKey.current = contextKey;

  const reconcileStartStatus = useCallback(async (): Promise<boolean> => {
    if (
      !gate.institutionId ||
      !assessmentId ||
      statusCheckInFlight.current
    ) return false;
    const requestedContext = currentContextKey.current;
    statusCheckInFlight.current = true;
    setCheckingStartStatus(true);
    try {
      const fresh = await tenantApiClient<StudentAssessmentDetailResponse>(
        `/me/assessments/${assessmentId}`,
        gate.institutionId,
      );
      if (requestedContext !== currentContextKey.current) return false;
      queryClient.setQueryData(assessmentKeys.studentDetail(gate, assessmentId), fresh);
      if (fresh.assessment.ownInProgressAttemptId) {
        setStartOutcomeUncertain(false);
        setStartStatusMessage(null);
        navigate(
          `/assessments/${assessmentId}/attempt/${fresh.assessment.ownInProgressAttemptId}`,
        );
        return true;
      }
      setStartOutcomeUncertain(false);
      setStartStatusMessage(t("detail.startNotFound"));
      return false;
    } catch {
      if (requestedContext === currentContextKey.current) {
        setStartStatusMessage(t("detail.startStatusCheckError"));
      }
      return false;
    } finally {
      statusCheckInFlight.current = false;
      if (requestedContext === currentContextKey.current) {
        setCheckingStartStatus(false);
      }
    }
  }, [
    assessmentId,
    gate.applicationUserId,
    gate.institutionId,
    gate.institutionMembershipId,
    navigate,
    queryClient,
    t,
  ]);

  useEffect(
    () =>
      subscribeAppLifecycle((event) => {
        if (event.type !== "resume" || !assessmentId || !gate.canRead) return;
        if (startOutcomeUncertain) {
          void reconcileStartStatus();
          return;
        }
        void queryClient.invalidateQueries({
          queryKey: assessmentKeys.studentDetail(gate, assessmentId),
          exact: true,
        });
        void queryClient.invalidateQueries({
          queryKey: assessmentKeys.attemptHistory(gate, assessmentId),
          exact: true,
        });
      }),
    [
      assessmentId,
      gate.applicationUserId,
      gate.canRead,
      gate.institutionId,
      gate.institutionMembershipId,
      queryClient,
      reconcileStartStatus,
      startOutcomeUncertain,
    ],
  );

  const handleStart = async (): Promise<void> => {
    if (
      !gate.institutionId ||
      !assessmentId ||
      starting ||
      startOutcomeUncertain ||
      startRequestInFlight.current
    ) return;
    const requestedContext = currentContextKey.current;
    startRequestInFlight.current = true;
    setStarting(true);
    setStartStatusMessage(null);
    try {
      const data = await tenantApiClient<{ attempt: { id: string } }>(
        `/me/assessments/${assessmentId}/attempts`,
        gate.institutionId,
        { method: "POST" },
      );
      if (requestedContext === currentContextKey.current) {
        navigate(`/assessments/${assessmentId}/attempt/${data.attempt.id}`);
      }
    } catch {
      if (requestedContext === currentContextKey.current) {
        setStartOutcomeUncertain(true);
        setStartStatusMessage(t("detail.startUncertain"));
        await reconcileStartStatus();
      }
    } finally {
      startRequestInFlight.current = false;
      setStarting(false);
    }
  };

  if (detail.isPending) return <p>{t("detail.loading")}</p>;
  if (detail.isError) return <p role="alert">{t("detail.loadError")}</p>;

  const a = detail.data.assessment;
  return (
    <div className="campus-page assessment-detail">
      <div className="flex items-start justify-between">
        <div>
          <h1 dir="auto" className="text-2xl font-bold">{a.title}</h1>
          <p className="text-sm text-gray-600">
            <bdi dir="auto">{a.subjectOffering.subject.name}</bdi> &middot; <bdi dir="auto">{a.subjectOffering.cohort.name}</bdi> &middot; <bdi dir="auto">{a.subjectOffering.term.name}</bdi>
          </p>
        </div>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${a.availability === "open" ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-600"}`}>
          {t(`availability.${a.availability}`)}
        </span>
      </div>
      {a.instructions && <div dir="auto" className="rounded border bg-white p-4 text-sm whitespace-pre-wrap">{a.instructions}</div>}
      <div className="text-sm text-gray-500 space-y-1">
        {a.timeLimitMinutes && <p>{t("detail.timeLimitMinutes", { count: formatNumber(a.timeLimitMinutes) })}</p>}
        <p>{t("detail.maxAttemptsUsed", { max: formatNumber(a.maxAttempts), used: formatNumber(a.attemptsUsed) })}</p>
        {a.ownInProgressAttemptId && <p className="text-yellow-700">{t("detail.inProgressNotice")}</p>}
      </div>
      {startStatusMessage && (
        <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          {startStatusMessage}
        </p>
      )}
      {a.ownInProgressAttemptId ? (
        <Link to={`/assessments/${assessmentId}/attempt/${a.ownInProgressAttemptId}`} className="inline-block rounded bg-yellow-600 px-4 py-2 text-white hover:bg-yellow-700">
          {t("detail.resumeAttempt")}
        </Link>
      ) : a.canStart ? (
        <div className="flex flex-wrap gap-3">
          <button onClick={handleStart} disabled={starting || startOutcomeUncertain} className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50">
            {starting ? t("detail.starting") : t("detail.startAttempt")}
          </button>
          {startOutcomeUncertain && (
            <button
              type="button"
              onClick={() => void reconcileStartStatus()}
              disabled={starting || checkingStartStatus}
              className="rounded border border-gray-300 bg-white px-4 py-2 text-gray-900 hover:bg-gray-50 disabled:opacity-50"
            >
              {checkingStartStatus
                ? t("detail.checkingStartStatus")
                : t("detail.checkStartStatus")}
            </button>
          )}
        </div>
      ) : null}
      {history.data && history.data.attempts.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold">{t("detail.pastAttempts")}</h2>
          <ul className="mt-2 space-y-2">
            {history.data.attempts.map((att) => (
              <li key={att.id} className="rounded border bg-white p-3 text-sm">
                <span>
                  {t("detail.attemptNumber", { number: formatNumber(att.attemptNumber) })} —{" "}
                  {att.status === "submitted" ? t("attemptStatus.submitted") : t("attemptStatus.in_progress")}
                </span>
                {att.status === "submitted" && (
                  <span>
                    {" — "}
                    {t("detail.score", {
                      score: formatNumber(Number(att.score)),
                      maxScore: formatNumber(Number(att.maxScore)),
                      percentage: formatNumber(Number(att.percentage)),
                    })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link to="/assessments" className="text-blue-700 hover:underline text-sm">{t("detail.backToAssessments")}</Link>
    </div>
  );
}
