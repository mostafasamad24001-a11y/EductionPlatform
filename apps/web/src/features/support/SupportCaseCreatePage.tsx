import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { useCreateSupportCase } from "./use-support-management";
import {
  SupportAttachmentPicker,
  attachmentRefsOf,
  attachmentsBlockSubmit,
  type SupportAttachmentDraft,
} from "./SupportAttachmentPicker";
import { supportContextKey, useSupportGate } from "./support-gate";

/** Requester plane — open a new case (subject + first message + attachments). */
export function SupportCaseCreatePage() {
  const { t } = useTranslation("support");
  const navigate = useNavigate();
  const gate = useSupportGate();
  const contextKey = supportContextKey(gate);
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const previousContextRef = useRef<string | null>(
    gate.scopeReady ? contextKey : null,
  );
  const createCase = useCreateSupportCase();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [drafts, setDrafts] = useState<SupportAttachmentDraft[]>([]);

  useEffect(() => {
    if (!gate.scopeReady) {
      if (previousContextRef.current !== null) {
        previousContextRef.current = null;
        setSubject("");
        setMessage("");
        setDrafts([]);
      }
      return;
    }
    if (previousContextRef.current === null) {
      previousContextRef.current = contextKey;
      return;
    }
    if (previousContextRef.current !== contextKey) {
      previousContextRef.current = contextKey;
      setSubject("");
      setMessage("");
      setDrafts([]);
    }
  }, [contextKey, gate.scopeReady]);

  const canSubmit =
    subject.trim().length > 0 &&
    message.trim().length > 0 &&
    !attachmentsBlockSubmit(drafts);

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || createCase.isPending) return;
    const requestContext = contextRef.current;
    createCase.mutate(
      {
        subject: subject.trim(),
        message: message.trim(),
        attachmentRefs: attachmentRefsOf(drafts),
      },
      {
        onSuccess: (created) => {
          if (contextRef.current !== requestContext) return;
          navigate(`/support/${created.id}`);
        },
      },
    );
  };

  return (
      <div className="campus-page batch3-page batch3-support-case max-w-2xl">
      <h1 className="text-2xl font-bold text-gray-900">{t("create.title")}</h1>
      <form className="mt-4" onSubmit={onSubmit}>
        <label className="block text-sm font-medium text-gray-700" htmlFor="case-subject">
          {t("create.subject")}
        </label>
        <input
          dir="auto"
          id="case-subject"
          value={subject}
          maxLength={200}
          onChange={(e) => setSubject(e.target.value)}
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />

        <label
          className="mt-4 block text-sm font-medium text-gray-700"
          htmlFor="case-message"
        >
          {t("create.message")}
        </label>
        <textarea
          id="case-message"
          dir="auto"
          rows={5}
          maxLength={5000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />

        {gate.canCreate && (
          <SupportAttachmentPicker
            institutionId={gate.institutionId!}
            contextKey={contextKey}
            drafts={drafts}
            onChange={setDrafts}
            disabled={createCase.isPending}
          />
        )}

        {createCase.isError && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {t("errors.send")}
          </p>
        )}

        <div className="mt-4 flex items-center gap-3">
          <button
            type="submit"
            disabled={!canSubmit || createCase.isPending}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("create.submit")}
          </button>
          <Link to="/support" className="text-sm text-blue-600 hover:underline">
            {t("create.cancel")}
          </Link>
        </div>
      </form>
    </div>
  );
}
