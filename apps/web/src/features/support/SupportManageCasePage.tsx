import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useStaffSupportCase, useStaffSupportTimeline } from "./use-support";
import {
  useAddStaffReply,
  useAddSupportInternalNote,
  useApplySupportStatusAction,
  useSupportAttachmentAccess,
} from "./use-support-management";
import {
  SupportAttachmentPicker,
  attachmentRefsOf,
  attachmentsBlockSubmit,
  type SupportAttachmentDraft,
} from "./SupportAttachmentPicker";
import { SupportTimeline } from "./SupportTimeline";
import { supportContextKey, useSupportGate } from "./support-gate";
import { SupportStatusBadge } from "./SupportStatusBadge";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import type { SupportCaseStatus, SupportCaseStatusAction } from "@education-template/shared";
import { Capacitor } from "@capacitor/core";
import {
  captureNativeFileContext,
  shareAuthorizedPrivateFile,
} from "@/lib/native-file-actions";

const TIMELINE_PAGE_SIZE = 50;

/** Legal server-authoritative transitions for display only — the server decides. */
const NEXT_ACTIONS: Record<SupportCaseStatus, readonly SupportCaseStatusAction[]> = {
  open: ["start", "resolve"],
  in_progress: ["resolve"],
  resolved: ["close"],
  closed: ["reopen"],
};

/** Staff plane — full conversation (incl. internal notes) + lifecycle controls. */
export function SupportManageCasePage() {
  const { t } = useTranslation("support");
  const { formatDate } = useInstitutionDateFormatters();
  const { caseId } = useParams<{ caseId: string }>();
  const id = caseId ?? "";
  const gate = useSupportGate();
  const contextKey = supportContextKey(gate);
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const previousContextRef = useRef<string | null>(
    gate.scopeReady ? contextKey : null,
  );
  const { data, isLoading, isError } = useStaffSupportCase(caseId ?? null);
  const [page, setPage] = useState({ limit: TIMELINE_PAGE_SIZE, offset: 0 });
  const timeline = useStaffSupportTimeline(caseId ?? null, page);
  const addReply = useAddStaffReply(id);
  const addNote = useAddSupportInternalNote(id);
  const applyStatus = useApplySupportStatusAction(id);
  const getAccess = useSupportAttachmentAccess("staff");
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<SupportAttachmentDraft[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<SupportAttachmentDraft[]>([]);
  const [attachmentError, setAttachmentError] = useState(false);

  useEffect(() => {
    if (!gate.scopeReady) {
      if (previousContextRef.current !== null) {
        previousContextRef.current = null;
        setReply("");
        setNote("");
        setReplyDrafts([]);
        setNoteDrafts([]);
        setAttachmentError(false);
      }
      return;
    }
    if (previousContextRef.current === null) {
      previousContextRef.current = contextKey;
      return;
    }
    if (previousContextRef.current !== contextKey) {
      previousContextRef.current = contextKey;
      setReply("");
      setNote("");
      setReplyDrafts([]);
      setNoteDrafts([]);
      setAttachmentError(false);
    }
  }, [contextKey, gate.scopeReady]);

  if (isLoading) {
    return <p>{t("list.loadMore")}...</p>;
  }

  if (isError || !data) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t("detail.notFound")}</h1>
        <Link
          to="/admin/support"
          className="mt-4 inline-block text-sm text-blue-600 hover:underline"
        >
          {t("manage.queueTitle")}
        </Link>
      </div>
    );
  }

  const canPublicReply = data.status !== "closed";
  const replyReady =
    reply.trim().length > 0 &&
    canPublicReply &&
    !attachmentsBlockSubmit(replyDrafts);
  const noteReady =
    note.trim().length > 0 && !attachmentsBlockSubmit(noteDrafts);

  const onReply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!replyReady || addReply.isPending) return;
    const requestContext = contextRef.current;
    setAttachmentError(false);
    addReply.mutate(
      { message: reply.trim(), attachmentRefs: attachmentRefsOf(replyDrafts) },
      {
        onSuccess: () => {
          if (contextRef.current !== requestContext) return;
          setReply("");
          setReplyDrafts([]);
        },
      },
    );
  };

  const onNote = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!noteReady || addNote.isPending) return;
    const requestContext = contextRef.current;
    setAttachmentError(false);
    addNote.mutate(
      { note: note.trim(), attachmentRefs: attachmentRefsOf(noteDrafts) },
      {
        onSuccess: () => {
          if (contextRef.current !== requestContext) return;
          setNote("");
          setNoteDrafts([]);
        },
      },
    );
  };

  const onStatusAction = (action: SupportCaseStatusAction) => {
    if (applyStatus.isPending) return;
    applyStatus.mutate({ action, expectedVersion: data.version });
  };

  const download = (
    messageId: string,
    attachmentId: string,
    filename: string,
    contentType: string,
  ): void => {
    void (async () => {
      try {
        const expectedContext = captureNativeFileContext();
        const url = await getAccess(id, messageId, attachmentId);
        if (Capacitor.isNativePlatform()) {
          await shareAuthorizedPrivateFile({
            url,
            filename,
            contentType,
            dialogTitle: t("attach.openShare"),
            expectedContext,
          });
        } else {
          window.open(url, "_blank", "noopener");
        }
      } catch {
        setAttachmentError(true);
      }
    })();
  };

  const statusError = applyStatus.isError;
  const noteError = addNote.isError;
  const replyError = addReply.isError;

  return (
    <div className="campus-page batch3-page batch3-support-case max-w-3xl">
      <Link to="/admin/support" className="text-sm text-blue-600 hover:underline">
        <span aria-hidden="true" className="directional-arrow">&larr;</span>{" "}{t("manage.queueTitle")}
      </Link>
      <div className="mt-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p dir="ltr" className="text-xs font-medium text-gray-400">{data.caseNumber}</p>
          <h1 dir="auto" className="text-2xl font-bold text-gray-900">{data.subject}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {t("manage.requester")}: <bdi dir="auto">{data.requester.displayName}</bdi>
          </p>
        </div>
        <SupportStatusBadge status={data.status} />
      </div>
      <div className="mt-2 flex items-center gap-4 text-xs text-gray-400">
        <time>
          {t("detail.updated")}: {formatDate(data.lastActivityAt)}
        </time>
        <span>{t("manage.version")}: {data.version}</span>
      </div>

      {/* Lifecycle controls — CAS version travels with every action. */}
      <section className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-gray-50 p-3">
        <span className="text-xs font-semibold uppercase text-gray-500">
          {t("manage.statusActions")}
        </span>
        {NEXT_ACTIONS[data.status].map((action) => (
          <button
            key={action}
            type="button"
            disabled={applyStatus.isPending}
            onClick={() => onStatusAction(action)}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t(`actions.${action}`)}
          </button>
        ))}
        {statusError && (
          <p role="alert" className="w-full text-xs text-red-600">
            {t("manage.staleVersion")}
          </p>
        )}
      </section>

      {/* Conversation — the staff timeline read model (public messages, status
          changes, case creation, internal notes) in one chronological stream. */}
      <div className="mt-6">
        <SupportTimeline
          events={timeline.data?.items ?? []}
          hasMore={timeline.data?.hasMore ?? false}
          offset={page.offset}
          isLoading={timeline.isLoading}
          onLoadEarlier={() =>
            setPage((p) => ({ ...p, offset: p.offset + p.limit }))
          }
          onLoadNewest={() => setPage((p) => ({ ...p, offset: 0 }))}
          onDownloadAttachment={download}
        />
        {timeline.isError && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {t("errors.load")}
          </p>
        )}
        {attachmentError && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {t("errors.download")}
          </p>
        )}
      </div>

      <section className="mt-6 space-y-6 border-t border-gray-200 pt-4">
        <form onSubmit={onReply}>
          <label htmlFor="staff-reply" className="block text-sm font-medium text-gray-700">
            {t("manage.replyLabel")}
          </label>
          <textarea
            id="staff-reply"
            dir="auto"
            name="reply"
            rows={3}
            maxLength={5000}
            required
            disabled={!canPublicReply}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100"
          />
          {!canPublicReply && (
            <p className="mt-1 text-xs text-gray-500">{t("detail.closedNotice")}</p>
          )}
          {gate.canCreate && (
            <SupportAttachmentPicker
              institutionId={gate.institutionId!}
            contextKey={contextKey}
              drafts={replyDrafts}
              onChange={setReplyDrafts}
              disabled={!canPublicReply || addReply.isPending}
            />
          )}
          {replyError && (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {t("errors.send")}
            </p>
          )}
          <button
            type="submit"
            disabled={!replyReady || addReply.isPending}
            className="mt-3 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("manage.sendReply")}
          </button>
        </form>

        <form onSubmit={onNote} className="rounded-md border border-purple-200 bg-purple-50 p-4">
          <label htmlFor="staff-note" className="block text-sm font-medium text-purple-900">
            {t("manage.noteLabel")}
          </label>
          <p className="mt-0.5 text-xs text-purple-700">{t("manage.noteHint")}</p>
          <textarea
            id="staff-note"
            dir="auto"
            name="note"
            rows={3}
            maxLength={5000}
            required
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mt-2 w-full rounded-md border border-purple-300 px-3 py-2 text-sm shadow-sm focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
          />
          {noteError && (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {t("errors.send")}
            </p>
          )}
          <button
            type="submit"
            disabled={!noteReady || addNote.isPending}
            className="mt-3 rounded-md bg-purple-700 px-4 py-2 text-sm font-medium text-white hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("manage.sendNote")}
          </button>
        </form>
      </section>
    </div>
  );
}
