import { useTranslation } from "react-i18next";
import { Capacitor } from "@capacitor/core";
import {
  type RequesterSupportTimelineEvent,
  type StaffSupportTimelineEvent,
} from "@education-template/shared";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";

/**
 * Support case activity timeline (Phase 8, Prompt 8).
 *
 * A support-domain read model rendered as one chronological stream:
 * case creation, public messages, status changes — and, on the staff plane
 * only, internal notes (the requester projection never contains them, so the
 * purple card can never render there by construction).
 *
 * Events arrive newest-first; the window is rendered oldest-first so the
 * newest event sits at the bottom like a conversation. Paging is the repo's
 * windowed replace-paging: "Load earlier events" swaps in the older window,
 * "Newest events" returns to the newest one.
 */

export type SupportTimelineEvent =
  | RequesterSupportTimelineEvent
  | StaffSupportTimelineEvent;

interface SupportTimelineProps {
  events: readonly SupportTimelineEvent[];
  hasMore: boolean;
  offset: number;
  isLoading: boolean;
  onLoadEarlier: () => void;
  onLoadNewest: () => void;
  /** Opens the authorized attachment on web or in the native share sheet. */
  onDownloadAttachment: (
    messageId: string,
    attachmentId: string,
    filename: string,
    contentType: string,
  ) => void;
}

export function SupportTimeline({
  events,
  hasMore,
  offset,
  isLoading,
  onLoadEarlier,
  onLoadNewest,
  onDownloadAttachment,
}: SupportTimelineProps) {
  const { t } = useTranslation("support");
  const { formatDate } = useInstitutionDateFormatters();
  const attachmentActionLabel = Capacitor.isNativePlatform()
    ? t("attach.openShare")
    : t("attach.download");
  const chronological = [...events].reverse();

  return (
    <section aria-label={t("timeline.title")}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="rounded border px-2 py-1 text-sm disabled:opacity-50"
          disabled={!hasMore || isLoading}
          onClick={onLoadEarlier}
        >
          {t("timeline.loadEarlier")}
        </button>
        {offset > 0 && (
          <button
            type="button"
            className="rounded border px-2 py-1 text-sm disabled:opacity-50"
            disabled={isLoading}
            onClick={onLoadNewest}
          >
            {t("timeline.newest")}
          </button>
        )}
      </div>

      <ol className="mt-3 space-y-3" data-testid="support-timeline">
        {chronological.map((event) => {
          const time = <time dateTime={event.occurredAt}>{formatDate(event.occurredAt)}</time>;

          if (event.type === "case_created") {
            return (
              <li key={event.id} className="text-sm text-gray-600">
                {t("timeline.caseCreated")} — {event.actor.displayName} ({time})
              </li>
            );
          }

          if (event.type === "status_changed") {
            const to = t(`status.${event.toStatus}`);
            return (
              <li key={event.id} className="text-sm text-gray-600">
                {event.fromStatus
                  ? t("timeline.statusChanged", {
                      from: t(`status.${event.fromStatus}`),
                      to,
                    })
                  : t("timeline.statusOpened", { to })}{" "}
                ({time})
              </li>
            );
          }

          const isInternal = event.type === "internal_note";
          const isRequester = event.actor.kind === "requester";
          const surface = isInternal
            ? "border-purple-300 bg-purple-50"
            : isRequester
              ? "border-blue-200 bg-blue-50"
              : "border-gray-200 bg-white";

          return (
            <li
              key={event.id}
              className={`rounded border p-3 ${surface}`}
              data-testid="timeline-event"
            >
              <p className="text-sm font-medium">
                <bdi dir="auto">{event.actor.displayName}</bdi>
                {isInternal && (
                  <span className="ms-2 rounded bg-purple-200 px-1 text-xs">
                    {t("visibility.internal")}
                  </span>
                )}{" "}
                <span className="font-normal text-gray-500">({time})</span>
              </p>
              <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm">{event.body}</p>
              {event.attachments.length > 0 && (
                <ul className="mt-2 space-y-1" aria-label={t("attach.attachments")}>
                  {event.attachments.map((attachment) => (
                    <li key={attachment.id} className="text-sm">
                      <button
                        type="button"
                        className="underline"
                        onClick={() =>
                          onDownloadAttachment(
                            event.id,
                            attachment.id,
                            attachment.originalFilename,
                            attachment.contentType,
                          )
                        }
                      >
                        {attachmentActionLabel} — <bdi dir="auto">{attachment.originalFilename}</bdi> (
                        <bdi dir="ltr">{Math.max(1, Math.round(attachment.byteSize / 1024))} KB</bdi>)
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
