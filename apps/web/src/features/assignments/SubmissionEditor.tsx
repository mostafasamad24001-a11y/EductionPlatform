import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AssignmentSubmissionResponse } from "@education-template/shared";
import { formatNumber } from "@/features/localization/formatters";
import { useAssignmentSubmission } from "./use-assignment-submissions";
export function SubmissionEditor({ assignmentId, submission, canSubmit }: { assignmentId: string; submission: AssignmentSubmissionResponse | null; canSubmit: boolean }) {
  const { t } = useTranslation("assignments");
  const [textContent, setTextContent] = useState(submission?.textContent ?? ""); const mutation = useAssignmentSubmission(assignmentId);
  useEffect(() => setTextContent(submission?.textContent ?? ""), [assignmentId, submission?.id, submission?.textContent]);
  if (!canSubmit) return <p className="rounded bg-gray-50 p-3 text-sm">{t("submission.readOnly")}</p>;
  return <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); mutation.mutate({ textContent }, {
    onSuccess: (data) => setTextContent(data.submission.textContent ?? ""),
  }); }}>
    <label className="block font-medium" htmlFor="submission-text">{t("submission.title")}</label>
    <textarea id="submission-text" dir="auto" rows={10} maxLength={20_000} required value={textContent} onChange={(e) => setTextContent(e.target.value)} className="w-full rounded border p-3" />
    <div className="flex justify-between text-sm text-gray-600"><span>{t("submission.remaining", { count: 20_000 - textContent.length, formattedCount: formatNumber(20_000 - textContent.length) })}</span>
      <button type="submit" disabled={mutation.isPending || !textContent.trim()} className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50">{submission ? t("submission.resubmit") : t("submission.submit")}</button></div>
    {mutation.isError ? <p role="alert" className="text-red-600">{t("submission.saveError")}</p> : null}
  </form>;
}
