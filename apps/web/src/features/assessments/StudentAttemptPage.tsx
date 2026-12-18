import {
  useState,
  useCallback,
  useRef,
  useEffect,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { useAssessmentGate } from "./assessment-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import { ApiClientError } from "@/lib/api-client";
import {
  appLifecycleStore,
  subscribeAppLifecycle,
} from "@/lib/app-lifecycle";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { registerNativeLeaveGuard } from "@/lib/native-navigation-state";
import type {
  StudentInProgressAttemptResponse,
  StudentSubmittedAttemptResult,
  SaveAnswersResponse,
} from "@education-template/shared";
import { formatNumber } from "@/features/localization/formatters";

type AttemptDetailResponse =
  | (StudentInProgressAttemptResponse & { submitted?: undefined })
  | { submitted: true; result: StudentSubmittedAttemptResult };

type AnswerRecord = {
  selectedChoiceIds?: string[] | null;
  booleanAnswer?: boolean | null;
};

type AttemptLoadResult = "active" | "submitted" | "expired" | "failed";

function answerSignature(
  answers: Record<string, AnswerRecord>,
): string {
  return JSON.stringify(
    Object.entries(answers)
      .map(([questionId, answer]) => ({
        questionId,
        selectedChoiceIds: [...(answer.selectedChoiceIds ?? [])].sort(),
        booleanAnswer: answer.booleanAnswer ?? null,
      }))
      .sort((left, right) => left.questionId.localeCompare(right.questionId)),
  );
}

function answerMapFromResponse(
  data: StudentInProgressAttemptResponse,
): Record<string, AnswerRecord> {
  const initial: Record<string, AnswerRecord> = {};
  for (const answer of data.currentAnswers) {
    initial[answer.questionId] = {
      selectedChoiceIds: answer.selectedChoiceIds,
      booleanAnswer: answer.booleanAnswer,
    };
  }
  return initial;
}

function Timer({ expiresAt }: { expiresAt: string | null }) {
  const [remaining, setRemaining] = useState<number | null>(null);
  const isAppActive = useSyncExternalStore(
    appLifecycleStore.subscribe,
    () => appLifecycleStore.getSnapshot().isActive,
    () => true,
  );
  useEffect(() => {
    if (!expiresAt) { setRemaining(null); return; }
    const update = () => {
      const ms = new Date(expiresAt).getTime() - Date.now();
      setRemaining(Math.max(0, Math.floor(ms / 1000)));
    };
    update();
    if (!isAppActive) return;
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [expiresAt, isAppActive]);
  if (remaining === null) return null;
  const m = Math.floor(remaining / 60);
  const s = remaining % 60;
  return (
    <span className={`font-mono text-sm ${remaining < 60 ? "text-red-600" : "text-gray-700"}`}>
      {formatNumber(m)}:{formatNumber(s).padStart(2, "0")}
    </span>
  );
}

export function StudentAttemptPage() {
  const { t } = useTranslation("assessments");
  const translateRef = useRef(t);
  translateRef.current = t;
  const gate = useAssessmentGate();
  const { formatStamp } = useInstitutionDateFormatters();
  const { assessmentId, attemptId } = useParams<{ assessmentId: string; attemptId: string }>();
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({});
  const [submitting, setSubmitting] = useState(false);
  const [checkingSubmissionStatus, setCheckingSubmissionStatus] = useState(false);
  const [result, setResult] = useState<StudentSubmittedAttemptResult | null>(null);
  const [submitOutcomeUncertain, setSubmitOutcomeUncertain] = useState(false);
  const [preparingToLeave, setPreparingToLeave] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [attemptData, setAttemptData] = useState<StudentInProgressAttemptResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [loadedContextKey, setLoadedContextKey] = useState("");
  const answersRef = useRef(answers);
  const answersDirtyRef = useRef(false);
  const lastSavedRef = useRef<string | null>(null);
  const savePromiseRef = useRef<Promise<boolean> | null>(null);
  const submitInFlightRef = useRef(false);
  const statusCheckInFlightRef = useRef(false);
  const leaveGuardInFlightRef = useRef(false);
  const requestGenerationRef = useRef(0);
  const activeLoadControllerRef = useRef<AbortController | null>(null);
  const isAppActive = useSyncExternalStore(
    appLifecycleStore.subscribe,
    () => appLifecycleStore.getSnapshot().isActive,
    () => true,
  );
  const contextKey = [
    gate.applicationUserId ?? "",
    gate.institutionMembershipId ?? "",
    gate.institutionId ?? "",
    assessmentId ?? "",
    attemptId ?? "",
  ].join(":");
  const currentContextKeyRef = useRef(contextKey);
  currentContextKeyRef.current = contextKey;

  const loadAttempt = useCallback(async ({
    showLoading = false,
    preserveLocalAnswers = true,
  }: {
    showLoading?: boolean;
    preserveLocalAnswers?: boolean;
  } = {}): Promise<AttemptLoadResult> => {
    if (!attemptId || !gate.institutionId) return "failed";
    const requestedContext = currentContextKeyRef.current;
    const requestGeneration = ++requestGenerationRef.current;
    activeLoadControllerRef.current?.abort();
    const controller = new AbortController();
    activeLoadControllerRef.current = controller;
    if (showLoading) setLoading(true);

    try {
      const data = await tenantApiClient<AttemptDetailResponse>(
        `/me/attempts/${attemptId}`,
        gate.institutionId,
        { signal: controller.signal },
      );
      if (
        requestGeneration !== requestGenerationRef.current ||
        requestedContext !== currentContextKeyRef.current
      ) {
        return "failed";
      }

      setLoadedContextKey(requestedContext);
      setPageError(null);
      setActionError(null);
      if (data.submitted) {
        setResult(data.result);
        setAttemptData(null);
        answersDirtyRef.current = false;
        setSubmitOutcomeUncertain(false);
        return "submitted";
      } else {
        setAttemptData(data);
        setResult(null);
        if (!preserveLocalAnswers || !answersDirtyRef.current) {
          const initial = answerMapFromResponse(data);
          answersRef.current = initial;
          setAnswers(initial);
          lastSavedRef.current = answerSignature(initial);
          answersDirtyRef.current = false;
        }
        return "active";
      }
    } catch (err: unknown) {
      if (
        controller.signal.aborted ||
        requestGeneration !== requestGenerationRef.current ||
        requestedContext !== currentContextKeyRef.current
      ) {
        return "failed";
      }
      const code = err instanceof ApiClientError ? err.code : "";
      if (
        code === "ASSESSMENT_ATTEMPT_EXPIRED" ||
        code === "ASSESSMENT_INVALID_STATE"
      ) {
        setAttemptData(null);
        setResult(null);
        setLoadedContextKey(requestedContext);
        setPageError(translateRef.current("studentAttempt.expired"));
        setSubmitOutcomeUncertain(false);
        return "expired";
      }
      if (showLoading) {
        setLoadedContextKey(requestedContext);
        setPageError(translateRef.current("studentAttempt.loadError"));
      } else {
        setActionError(translateRef.current("studentAttempt.statusCheckError"));
      }
      return "failed";
    } finally {
      if (activeLoadControllerRef.current === controller) {
        activeLoadControllerRef.current = null;
      }
      if (
        showLoading &&
        requestGeneration === requestGenerationRef.current &&
        requestedContext === currentContextKeyRef.current
      ) {
        setLoading(false);
      }
    }
  }, [
    attemptId,
    assessmentId,
    gate.applicationUserId,
    gate.institutionMembershipId,
    gate.institutionId,
  ]);

  useEffect(() => {
    void loadAttempt({ showLoading: true, preserveLocalAnswers: false });
    return () => {
      requestGenerationRef.current += 1;
      activeLoadControllerRef.current?.abort();
      activeLoadControllerRef.current = null;
    };
  }, [loadAttempt]);

  useEffect(
    () =>
      subscribeAppLifecycle((event) => {
        if (event.type === "resume") {
          void loadAttempt({ preserveLocalAnswers: true }).then((status) => {
            if (submitOutcomeUncertain && status === "active") {
              setSubmitOutcomeUncertain(false);
              setActionError(
                translateRef.current("studentAttempt.submitStillActive"),
              );
            }
          });
        }
      }),
    [loadAttempt, submitOutcomeUncertain],
  );

  const doSave = useCallback(async (): Promise<boolean> => {
    if (!attemptId || !gate.institutionId) return false;
    if (savePromiseRef.current) return savePromiseRef.current;

    const requestedContext = currentContextKeyRef.current;
    const currentAnswers = answersRef.current;
    const payload = Object.entries(currentAnswers).map(([questionId, a]) => ({
      questionId,
      selectedChoiceIds: a.selectedChoiceIds ?? null,
      booleanAnswer: a.booleanAnswer ?? null,
    }));
    const signature = answerSignature(currentAnswers);
    if (payload.length === 0) {
      lastSavedRef.current = signature;
      answersDirtyRef.current = false;
      return true;
    }
    if (signature === lastSavedRef.current) return true;

    const pendingSave = (async (): Promise<boolean> => {
      try {
        await tenantApiClient<SaveAnswersResponse>(
          `/me/attempts/${attemptId}/answers`,
          gate.institutionId!,
          {
            method: "PUT",
            body: JSON.stringify({ answers: payload }),
          },
        );
        if (requestedContext === currentContextKeyRef.current) {
          lastSavedRef.current = signature;
          if (answerSignature(answersRef.current) === signature) {
            answersDirtyRef.current = false;
          }
          setActionError(null);
        }
        return true;
      } catch (err: unknown) {
        if (requestedContext === currentContextKeyRef.current) {
          setActionError(translateRef.current("studentAttempt.saveError"));
          const code = err instanceof ApiClientError ? err.code : "";
          if (
            code === "ASSESSMENT_ATTEMPT_EXPIRED" ||
            code === "ASSESSMENT_INVALID_STATE"
          ) {
            void loadAttempt({ preserveLocalAnswers: true });
          }
        }
        return false;
      }
    })();
    savePromiseRef.current = pendingSave;
    try {
      return await pendingSave;
    } finally {
      if (savePromiseRef.current === pendingSave) {
        savePromiseRef.current = null;
      }
    }
  }, [attemptId, gate.institutionId, loadAttempt]);

  const confirmLeaveAttempt = useCallback(async (): Promise<boolean> => {
    if (loading || loadedContextKey !== contextKey) {
      setActionError(translateRef.current("studentAttempt.leavePending"));
      return false;
    }
    if (pageError || !attemptData || result) return true;
    if (submitInFlightRef.current || statusCheckInFlightRef.current) {
      setActionError(translateRef.current("studentAttempt.leavePending"));
      return false;
    }
    if (leaveGuardInFlightRef.current) return false;

    leaveGuardInFlightRef.current = true;
    setPreparingToLeave(true);
    setActionError(null);
    try {
      // An autosave may still be writing an older answer snapshot. Check the
      // signature again and save the latest stable snapshot before asking
      // whether the learner wants to leave this still-active attempt.
      for (let pass = 0; pass < 2; pass += 1) {
        if (answerSignature(answersRef.current) === lastSavedRef.current) break;
        if (!(await doSave())) return false;
      }
      if (answerSignature(answersRef.current) !== lastSavedRef.current) {
        setActionError(translateRef.current("studentAttempt.saveError"));
        return false;
      }
      return window.confirm(translateRef.current("studentAttempt.leaveConfirm"));
    } finally {
      leaveGuardInFlightRef.current = false;
      setPreparingToLeave(false);
    }
  }, [
    attemptData,
    contextKey,
    doSave,
    loadedContextKey,
    loading,
    pageError,
    result,
  ]);

  useEffect(() => {
    if (!attemptId) return;
    const unregister = registerNativeLeaveGuard(
      Symbol("active-assessment-attempt"),
      confirmLeaveAttempt,
    );
    const preventAccidentalUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    if (!result && !pageError) {
      window.addEventListener("beforeunload", preventAccidentalUnload);
    }
    return () => {
      unregister();
      window.removeEventListener("beforeunload", preventAccidentalUnload);
    };
  }, [attemptId, pageError, result, confirmLeaveAttempt]);

  useEffect(() => {
    if (!attemptData || result || !isAppActive) return;
    const saveTimer = setInterval(() => {
      void doSave();
    }, 30000);
    return () => clearInterval(saveTimer);
  }, [attemptData, result, isAppActive, doSave]);

  const handleSelectChoice = (questionId: string, choiceId: string, multi: boolean) => {
    if (leaveGuardInFlightRef.current) return;
    setActionError(null);
    answersDirtyRef.current = true;
    setAnswers(prev => {
      const cur = prev[questionId]?.selectedChoiceIds ?? [];
      const next = multi
        ? cur.includes(choiceId) ? cur.filter(c => c !== choiceId) : [...cur, choiceId]
        : [choiceId];
      const updated = { ...prev, [questionId]: { selectedChoiceIds: next } };
      answersRef.current = updated;
      return updated;
    });
  };

  const handleSelectBool = (questionId: string, val: boolean) => {
    if (leaveGuardInFlightRef.current) return;
    setActionError(null);
    answersDirtyRef.current = true;
    setAnswers(prev => {
      const updated = { ...prev, [questionId]: { booleanAnswer: val } };
      answersRef.current = updated;
      return updated;
    });
  };

  const checkSubmissionStatus = async (): Promise<void> => {
    if (statusCheckInFlightRef.current || leaveGuardInFlightRef.current) return;
    statusCheckInFlightRef.current = true;
    setCheckingSubmissionStatus(true);
    try {
      const status = await loadAttempt({ preserveLocalAnswers: true });
      if (status === "active") {
        setSubmitOutcomeUncertain(false);
        setActionError(translateRef.current("studentAttempt.submitStillActive"));
      }
    } finally {
      statusCheckInFlightRef.current = false;
      setCheckingSubmissionStatus(false);
    }
  };

  const handleSubmit = async () => {
    if (
      !attemptId ||
      !gate.institutionId ||
      submitting ||
      submitInFlightRef.current ||
      submitOutcomeUncertain ||
      leaveGuardInFlightRef.current
    ) return;
    if (!window.confirm(t("studentAttempt.submitConfirm"))) return;
    submitInFlightRef.current = true;
    setSubmitting(true);
    setActionError(null);
    try {
      const saved = await doSave();
      if (!saved) return;
      const data = await tenantApiClient<StudentSubmittedAttemptResult>(`/me/attempts/${attemptId}/submit`, gate.institutionId, { method: "POST" });
      if (currentContextKeyRef.current === contextKey) {
        setResult(data);
        setAttemptData(null);
        setSubmitOutcomeUncertain(false);
        answersDirtyRef.current = false;
      }
    } catch {
      if (currentContextKeyRef.current === contextKey) {
        setSubmitOutcomeUncertain(true);
        setActionError(translateRef.current("studentAttempt.submitUncertain"));
        const status = await loadAttempt({ preserveLocalAnswers: true });
        if (status === "active") {
          setSubmitOutcomeUncertain(false);
          setActionError(translateRef.current("studentAttempt.submitStillActive"));
        }
      }
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading || loadedContextKey !== contextKey) {
    return <p>{t("studentAttempt.loading")}</p>;
  }
  if (pageError) return <p role="alert">{pageError}</p>;

  if (result) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">{t("studentAttempt.submittedTitle")}</h1>
        <p>{t("studentAttempt.score", {
          score: formatNumber(Number(result.score)),
          maxScore: formatNumber(Number(result.maxScore)),
          percentage: formatNumber(Number(result.percentage)),
        })}</p>
        <p>{t("studentAttempt.submittedAt", { date: formatStamp(result.submittedAt) })}</p>
        <a href={`/assessments/${assessmentId}`} className="text-blue-700 hover:underline">{t("studentAttempt.backToAssessment")}</a>
      </div>
    );
  }

  if (!attemptData) return <p>{t("studentAttempt.noData")}</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t("studentAttempt.attemptNumber", { number: formatNumber(attemptData.attempt.attemptNumber) })}</h1>
        <Timer expiresAt={attemptData.attempt.expiresAt} />
      </div>
      {actionError && (
        <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-amber-950">
          {actionError}
        </p>
      )}
      {preparingToLeave && (
        <p role="status" className="text-sm text-gray-700">
          {t("studentAttempt.savingBeforeLeave")}
        </p>
      )}
      {attemptData.questions.map((q, idx: number) => (
        <div key={q.id} className="rounded border bg-white p-4">
          <p className="font-medium"><bdi dir="ltr">{formatNumber(idx + 1)}.</bdi>{" "}<bdi dir="auto">{q.text}</bdi></p>
          {q.questionType === "true_false" ? (
            <div className="mt-2 flex gap-4">
              {[true, false].map(v => (
                <label key={String(v)} className="flex items-center gap-1">
                  <input type="radio" name={q.id} checked={answers[q.id]?.booleanAnswer === v} disabled={preparingToLeave} onChange={() => handleSelectBool(q.id, v)} />
                  {v ? t("studentAttempt.true") : t("studentAttempt.false")}
                </label>
              ))}
            </div>
          ) : (
            <div className="mt-2 space-y-1">
              {q.choices?.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input
                    type={q.questionType === "multiple_choice" ? "checkbox" : "radio"}
                    name={q.id}
                    checked={(answers[q.id]?.selectedChoiceIds ?? []).includes(c.id)}
                    disabled={preparingToLeave}
                    onChange={() => handleSelectChoice(q.id, c.id, q.questionType === "multiple_choice")}
                  />
                  <bdi dir="auto">{c.text}</bdi>
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting || submitOutcomeUncertain || preparingToLeave}
          className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {submitting ? t("studentAttempt.submitting") : t("studentAttempt.submit")}
        </button>
        {submitOutcomeUncertain && (
          <button
            type="button"
            onClick={() => void checkSubmissionStatus()}
            disabled={submitting || checkingSubmissionStatus || preparingToLeave}
            className="rounded border border-gray-300 bg-white px-4 py-2 text-gray-900 hover:bg-gray-50 disabled:opacity-50"
          >
            {checkingSubmissionStatus
              ? t("studentAttempt.checkingStatus")
              : t("studentAttempt.checkStatus")}
          </button>
        )}
      </div>
    </div>
  );
}
