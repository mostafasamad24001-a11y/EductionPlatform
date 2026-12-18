import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useOwnSupportCase, useOwnSupportTimeline } from "./use-support";
import {
  attachmentRefsOf,
  attachmentsBlockSubmit,
  type SupportAttachmentDraft,
} from "./SupportAttachmentPicker";
import { SupportAttachmentPicker } from "./SupportAttachmentPicker";
import { SupportTimeline } from "./SupportTimeline";
import {
  useAddSupportReply,
  useSupportAttachmentAccess,
} from "./use-support-management";
import { supportContextKey, useSupportGate } from "./support-gate";
import { SupportStatusBadge } from "./SupportStatusBadge";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { Capacitor } from "@capacitor/core";
import {
  captureNativeFileContext,
  shareAuthorizedPrivateFile,
} from "@/lib/native-file-actions";

const TIMELINE_PAGE_SIZE = 50;

/**
 * Requester plane — own case conversation.
 *
 * The conversation is the requester TIMELINE read model: public messages,
 * status changes and case creation in one stream. Internal notes have no
 * representation in this projection, so the reply box is the only input.
 */
export function SupportCasePage() {
  const { t } = useTranslation("support");
  const { formatDate } = useInstitutionDateFormatters();
  const { caseId } = useParams<{ caseId: string }>();
  const gate = useSupportGate();
  const contextKey = supportContextKey(gate);
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const previousContextRef = useRef<string | null>(
    gate.scopeReady ? contextKey : null,
  );
  const { data, isLoading, isError } = useOwnSupportCase(caseId ?? null);
  const [page, setPage] = useState({ limit: TIMELINE_PAGE_SIZE, offset: 0 });
  const timeline = useOwnSupportTimeline(caseId ?? null, page);
  const addReply = useAddSupportReply(caseId ?? "");
  const getAccess = useSupportAttachmentAccess("own");
  const [message, setMessage] = useState("");
  const [drafts, setDrafts] = useState<SupportAttachmentDraft[]>([]);
  const [attachmentError, setAttachmentError] = useState(false);

  useEffect(() => {
    if (!gate.scopeReady) {
      if (previousContextRef.current !== null) {
        previousContextRef.current = null;
        setMessage("");
        setDrafts([]);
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
      setMessage("");
      setDrafts([]);
      setAttachmentError(false);
    }
  }, [contextKey, gate.scopeReady]);

  if (isLoading) {
    return <p>{t("list.loadMore")}...</p>;
  }

  if (isError || !data) {
    return <p role="alert">{t("errors.load")}</p>;
  }

  const isClosed = data.status === "closed";
  const attachmentsBusy = attachmentsBlockSubmit(drafts);
  const canSend = message.trim().length > 0 && !attachmentsBusy;

  const onSend = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canSend || addReply.isPending) return;
    const requestContext = contextRef.current;
    setAttachmentError(false);
    addReply.mutate(
      { message: message.trim(), attachmentRefs: attachmentRefsOf(drafts) },
      {
        onSuccess: () => {
          if (contextRef.current !== requestContext) return;
          setMessage("");
          setDrafts([]);
        },
      },
    );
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
        const url = await getAccess(caseId!, messageId, attachmentId);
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

  return (
    <div className="campus-page batch3-page batch3-support-case max-w-2xl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 dir="auto" className="text-2xl font-bold text-gray-900">{data.subject}</h1>
          <p dir="ltr" className="mt-1 text-sm text-gray-500">{data.caseNumber}</p>
        </div>
        <SupportStatusBadge status={data.status} />
      </div>

      <dl className="mt-3 flex flex-wrap gap-4 text-sm text-gray-500">
        <div>
          <dt className="inline font-medium">{t("detail.created")}: </dt>
          <dd className="inline">{formatDate(data.createdAt)}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{t("detail.updated")}: </dt>
          <dd className="inline">{formatDate(data.lastActivityAt)}</dd>
        </div>
        {data.resolvedAt && (
          <div>
            <dt className="inline font-medium">{t("detail.resolvedAt")}: </dt>
            <dd className="inline">{formatDate(data.resolvedAt)}</dd>
          </div>
        )}
      </dl>

      <div className="mt-4">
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
      </div>

      {timeline.isError && (
        <p role="alert" className="mt-3">
          {t("errors.load")}
        </p>
      )}
      {attachmentError && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t("errors.download")}
        </p>
      )}

      {isClosed ? (
        <p className="mt-4 rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
          {t("detail.closedNotice")}
        </p>
      ) : (
        <form className="mt-4" onSubmit={onSend}>
          <label className="block text-sm font-medium text-gray-700" htmlFor="reply-body">
            {t("detail.replyLabel")}
          </label>
          <textarea
            id="reply-body"
            dir="auto"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
          />
          {gate.canCreate && (
            <SupportAttachmentPicker
              institutionId={gate.institutionId!}
            contextKey={contextKey}
              drafts={drafts}
              onChange={setDrafts}
              disabled={addReply.isPending}
            />
          )}
          <button
            type="submit"
            disabled={!canSend || addReply.isPending}
            className="mt-3 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {t("detail.send")}
          </button>
          {(addReply.isError || attachmentError) && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {t("errors.send")}
            </p>
          )}
        </form>
      )}

      <p className="mt-6">
        <Link to="/support" className="text-sm text-blue-600 underline">
          {t("list.title")}
        </Link>
      </p>
    </div>
  );
}
