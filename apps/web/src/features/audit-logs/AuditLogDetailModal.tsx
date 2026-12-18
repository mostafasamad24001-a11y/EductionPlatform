import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";
import { useAuditLogDetail } from "./use-audit-logs";
import { auditActionLabel, auditEntityLabel } from "./audit-log-labels";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";

function formatTimestamp(
  iso: string,
  locale?: string,
  timeZone?: string,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale || undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

function MetadataList({ metadata }: { metadata: Record<string, unknown> | null }) {
  const { t } = useTranslation("audit-log");
  if (!metadata || Object.keys(metadata).length === 0) {
    return <p className="text-sm text-gray-500">{t("detail.noMetadata")}</p>;
  }
  const entries = Object.entries(metadata);
  return (
    <dl className="space-y-2">
      {entries.map(([key, value]) => (
        <div key={key} className="rounded-md bg-gray-50 px-3 py-2">
           <dt dir="ltr" className="text-xs font-semibold uppercase tracking-wide text-gray-500">{key}</dt>
          <dd className="mt-0.5 break-words text-sm text-gray-800">
             <bdi dir="auto">
               {typeof value === "string"
                 ? value
                 : typeof value === "number" || typeof value === "boolean"
                   ? String(value)
                   : JSON.stringify(value)}
             </bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

type AuditLogDetailModalProps = {
  auditLogId: string;
  onClose: () => void;
};

export function AuditLogDetailModal({
  auditLogId,
  onClose,
}: AuditLogDetailModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation("audit-log");
  const { settings } = useInstitutionSettings();
  const { data, isLoading, isError } = useAuditLogDetail(auditLogId);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, {
    initialFocusRef: closeButtonRef,
    onEscape: onClose,
  });

  return (
    <div className="app-dialog-overlay-safe fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-log-detail-title"
        tabIndex={-1}
        className="app-dialog-surface w-full max-w-lg rounded-md bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id="audit-log-detail-title" className="text-lg font-semibold text-gray-900">
            {t("detail.title")}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label={t("detail.close")}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {t("detail.close")}
          </button>
        </div>

        {isLoading && (
          <p role="status" className="text-sm text-gray-500">
            {t("loading")}
          </p>
        )}
        {isError && (
          <p role="alert" className="text-sm text-red-700">
            {t("detail.notFound")}
          </p>
        )}
        {data && (
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="font-semibold text-gray-600">{t("detail.actor")}</dt>
              <dd className="text-gray-900" data-testid="detail-actor">
                <bdi dir="auto">{data.actorDisplayName ?? t("actor.unknown")}</bdi>
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-gray-600">{t("detail.roles")}</dt>
              <dd className="text-gray-900"><bdi dir="ltr">{data.actorRoles.join(", ") || "—"}</bdi></dd>
            </div>
            <div>
              <dt className="font-semibold text-gray-600">{t("detail.action")}</dt>
              <dd className="text-gray-900" data-testid="detail-action">
                {auditActionLabel(t, data.action)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-gray-600">{t("detail.target")}</dt>
              <dd className="text-gray-900">
                {auditEntityLabel(t, data.targetEntity)}
                {data.targetLabel ? <> — <bdi dir="auto">{data.targetLabel}</bdi></> : ""}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-gray-600">{t("detail.targetId")}</dt>
              <dd className="break-all text-gray-900"><bdi dir="ltr">{data.targetEntityId ?? t("target.none")}</bdi></dd>
            </div>
            <div>
              <dt className="font-semibold text-gray-600">{t("detail.timestamp")}</dt>
              <dd dir="auto" className="text-gray-900" data-testid="detail-timestamp">
                {formatTimestamp(data.createdAt, i18n.language, settings.timezone)}
              </dd>
            </div>
            <div>
              <dt className="mb-1 font-semibold text-gray-600">{t("detail.metadata")}</dt>
              <dd>
                <MetadataList metadata={data.metadata} />
              </dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
}
