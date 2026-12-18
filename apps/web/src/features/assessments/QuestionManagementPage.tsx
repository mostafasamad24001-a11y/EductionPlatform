import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link } from "react-router";
import { useAssessmentQuestions, type ManagerChoiceRow } from "./use-assessment-management";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAssessmentGate } from "./assessment-gate";
import { useQueryClient } from "@tanstack/react-query";
import { assessmentKeys } from "./assessment-keys";
import { resolveSubmitError } from "@/lib/forms";
import { formatNumber } from "@/features/localization/formatters";

export function QuestionManagementPage() {
  const { t } = useTranslation("assessments");
  const gate = useAssessmentGate();
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const qc = useQueryClient();
  const questionsQuery = useAssessmentQuestions(assessmentId!);
  const [newText, setNewText] = useState("");
  const [newType, setNewType] = useState<"single_choice" | "multiple_choice" | "true_false">("single_choice");
  const [newPoints, setNewPoints] = useState("1");
  const [newCorrectBool, setNewCorrectBool] = useState<boolean | null>(null);
  const [newChoices, setNewChoices] = useState<{ text: string; isCorrect: boolean }[]>([
    { text: "", isCorrect: false },
    { text: "", isCorrect: false },
  ]);
  // Question authoring keeps a LOCAL array editor (dynamic choice rows) instead
  // of RHF: choice rows have no stable shared create-schema target yet, so the
  // editor owns its state while submit is still guarded and errors are surfaced.
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const invalidate = () => qc.invalidateQueries({ queryKey: assessmentKeys.all });

  const handleCreateQuestion = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!gate.institutionId || !assessmentId) return;
    if (!newText.trim()) {
      setFormError(t("questions.textRequired"));
      return;
    }
    setFormError(null);
    const body: {
      questionType: typeof newType;
      text: string;
      points: number;
      choices?: { text: string; isCorrect: boolean }[];
      correctBoolean?: boolean | null;
    } = { questionType: newType, text: newText, points: Number(newPoints) };
    if (newType === "true_false") { body.correctBoolean = newCorrectBool; }
    else { body.choices = newChoices.filter(c => c.text); }
    setSubmitting(true);
    try {
      await tenantApiClient(`/assessments/${assessmentId}/questions`, gate.institutionId, {
        method: "POST", body: JSON.stringify(body),
      });
      setNewText(""); setNewPoints("1"); setNewCorrectBool(null);
      setNewChoices([{ text: "", isCorrect: false }, { text: "", isCorrect: false }]);
      invalidate();
    } catch (caught) {
      const resolution = resolveSubmitError(caught, ["text", "points", "choices"]);
      setFormError(
        resolution.kind === "form"
          ? resolution.message
           : Object.values(resolution.fieldErrors)[0] ?? t("questions.saveFailed"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteQuestion = async (qid: string) => {
    if (!gate.institutionId || !assessmentId) return;
    if (!window.confirm(t("questions.deleteConfirm"))) return;
    await tenantApiClient(`/assessments/${assessmentId}/questions/${qid}`, gate.institutionId, { method: "DELETE" });
    invalidate();
  };

  const handleDeleteChoice = async (qid: string, cid: string) => {
    if (!gate.institutionId || !assessmentId) return;
    await tenantApiClient(`/assessments/${assessmentId}/questions/${qid}/choices/${cid}`, gate.institutionId, { method: "DELETE" });
    invalidate();
  };

  if (questionsQuery.isPending) return <p>{t("questions.loading")}</p>;
  if (questionsQuery.isError) return <p role="alert">{t("questions.loadError")}</p>;

  const questions = questionsQuery.data!.questions ?? [];
  const allChoices = questionsQuery.data!.choices ?? [];
  const choicesByQ = new Map<string, ManagerChoiceRow[]>();
  for (const c of allChoices) { const list = choicesByQ.get(c.question_id) ?? []; list.push(c); choicesByQ.set(c.question_id, list); }

  return (
    <div className="campus-page assessment-detail">
      <h1>{t("questions.managementTitle")}</h1>
      <form noValidate onSubmit={(e) => void handleCreateQuestion(e)} className="campus-form-surface space-y-3">
        <h2 className="font-semibold">{t("questions.addTitle")}</h2>
        <div>
          <label htmlFor="question-type" className="block text-sm font-medium text-gray-700">{t("questions.type")}</label>
          <select id="question-type" value={newType} onChange={e => { setNewType(e.target.value as "single_choice" | "multiple_choice" | "true_false"); setFormError(null); }} className="mt-1 rounded border px-2 py-1 text-sm">
            <option value="single_choice">{t("questions.singleChoice")}</option>
            <option value="multiple_choice">{t("questions.multipleChoice")}</option>
            <option value="true_false">{t("questions.trueFalse")}</option>
          </select>
        </div>
        <div>
          <label htmlFor="question-text" className="block text-sm font-medium text-gray-700">{t("questions.text")}</label>
          <textarea id="question-text" dir="auto" value={newText} onChange={e => { setNewText(e.target.value); setFormError(null); }} placeholder={t("questions.text")} aria-invalid={formError !== null || undefined} className="mt-1 w-full rounded border px-3 py-2 text-sm" rows={2} />
        </div>
        <div>
          <label htmlFor="question-points" className="block text-sm font-medium text-gray-700">{t("questions.points")}</label>
          <input id="question-points" type="number" value={newPoints} onChange={e => setNewPoints(e.target.value)} className="mt-1 w-24 rounded border px-2 py-1 text-sm" min={0.01} max={1000} placeholder={t("questions.points")} />
        </div>
        {newType === "true_false" ? (
          <fieldset>
            <legend className="text-sm font-medium text-gray-700">{t("questions.correctAnswer")}</legend>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1"><input type="radio" name="new-tf" checked={newCorrectBool === true} onChange={() => setNewCorrectBool(true)} /> {t("common.true")}</label>
              <label className="flex items-center gap-1"><input type="radio" name="new-tf" checked={newCorrectBool === false} onChange={() => setNewCorrectBool(false)} /> {t("common.false")}</label>
            </div>
          </fieldset>
        ) : (
          <fieldset>
            <legend className="text-sm font-medium text-gray-700">{t("questions.choicesHelp")}</legend>
            <div className="space-y-2">
              {newChoices.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input type="checkbox" aria-label={t("questions.choiceCorrect", { number: formatNumber(i + 1) })} checked={c.isCorrect} onChange={e => setNewChoices(prev => prev.map((x, j) => j === i ? { ...x, isCorrect: e.target.checked } : x))} />
                  <input dir="auto" value={c.text} aria-label={t("questions.choiceText", { number: formatNumber(i + 1) })} onChange={e => setNewChoices(prev => prev.map((x, j) => j === i ? { ...x, text: e.target.value } : x))} placeholder={t("questions.choicePlaceholder", { number: formatNumber(i + 1) })} className="flex-1 rounded border px-2 py-1 text-sm" />
                </div>
              ))}
              <button type="button" onClick={() => setNewChoices(prev => [...prev, { text: "", isCorrect: false }])} className="text-sm text-blue-600 hover:underline">+ {t("questions.addChoice")}</button>
            </div>
          </fieldset>
        )}
        {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
        <button type="submit" disabled={submitting} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50">{submitting ? t("questions.adding") : t("questions.addTitle")}</button>
      </form>
      <div className="space-y-4">
        {questions.map((q, idx: number) => {
          const qChoices = choicesByQ.get(q.id) ?? [];
          return (
            <div key={q.id} className="rounded border bg-white p-4">
              <div className="flex justify-between">
                <span className="font-medium"><bdi dir="ltr">{formatNumber(idx + 1)}.</bdi>{" "}<bdi dir="auto">{q.text}</bdi></span>
                <button onClick={() => handleDeleteQuestion(q.id)} className="text-sm text-red-600 hover:underline">{t("questions.delete")}</button>
              </div>
              <p className="text-xs text-gray-500 mt-1">{q.questionType === "single_choice" ? t("questionTypes.singleChoice") : q.questionType === "multiple_choice" ? t("questionTypes.multipleChoice") : t("questionTypes.trueFalse")} · {formatNumber(Number(q.points))} {t("questions.pointsShort")}</p>
              {qChoices.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {qChoices.map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <span>{c.is_correct ? "\u2713" : "\u2013"}</span>
                      <bdi dir="auto">{c.text}</bdi>
                      <button onClick={() => handleDeleteChoice(q.id, c.id)} className="text-xs text-red-500 hover:underline">{t("questions.remove")}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <Link to={`/assessments/manage/${assessmentId}`} className="text-blue-700 hover:underline text-sm">{t("questions.backToAssessment")}</Link>
    </div>
  );
}
