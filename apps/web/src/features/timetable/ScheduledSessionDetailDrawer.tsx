import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { ApiClientError } from "@/lib/api-client";
import { useScheduledSession } from "./use-scheduled-session";
import { summariseTeachers } from "./ScheduledSessionCard";
import {
  mapTimetableError,
  timetableDetailNotFound,
} from "./timetable-error-map";
import { useTimetableManageGate } from "./timetable-manage-gate";
import { ScheduledSessionForm } from "./ScheduledSessionForm";
import { SessionActionConfirmDialog } from "./SessionActionConfirmDialog";
import { useScheduledSessionMutations } from "./use-scheduled-session-mutations";
import { mapTimetableMutationError } from "./timetable-mutation-error-map";
import { formatCivilDate, formatCivilTime } from "../localization/formatters";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";

type ActionKind = "cancel" | "reactivate" | "delete";

/**
 * Single detail shell with VIEW and EDIT modes.
 *
 * VIEW (read caller): informational only — NO write controls, matching the
 * original read-only drawer.
 * VIEW (manage caller): shows Edit, and — depending on status — Cancel
 * (scheduled) or Reactivate (cancelled), plus Delete. Each destructive /
 * status-changing action goes through an explicit confirmation dialog.
 * EDIT (manage caller): swaps the body to the shared edit form with the
 * offering rendered read-only.
 *
 * 404 renders a safe not-found message (anti-enumeration).
 */
export function ScheduledSessionDetailDrawer({
  sessionId,
  onClose,
}: {
  sessionId: string;
  onClose: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const panelRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const authorization = useAuthorization();
  const [editing, setEditing] = useState(false);
  const [pendingAction, setPendingAction] = useState<ActionKind | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  useModalFocus(panelRef, {
    onEscape: () => {
      if (pendingAction) setPendingAction(null);
      else if (editing) setEditing(false);
      else onClose();
    },
  });

  const gate = useTimetableManageGate();
  const mutations = useScheduledSessionMutations();

  const { data, isPending, isError, error, refetch } = useScheduledSession(
    sessionId,
  );

  const isNotFound =
    error instanceof ApiClientError &&
    error.status === 404 &&
    data === undefined;

  const canManage = gate.ready;

  const actionBusy =
    mutations.cancelSession.isPending ||
    mutations.reactivateSession.isPending ||
    mutations.deleteSession.isPending;

  const handleClose = () => {
    if (actionBusy) return;
    setPendingAction(null);
    setEditing(false);
    onClose();
  };

  const confirmAction = async () => {
    if (!pendingAction || !data) return;
    setActionError(null);
    try {
      if (pendingAction === "cancel") await mutations.cancelSession.mutateAsync(data.id);
      if (pendingAction === "reactivate") await mutations.reactivateSession.mutateAsync(data.id);
      if (pendingAction === "delete") await mutations.deleteSession.mutateAsync(data.id);
      setPendingAction(null);
      handleClose();
    } catch (err) {
      setActionError(mapTimetableMutationError(err, pendingAction));
    }
  };

  return (
    <div className="app-dialog-edge-overlay fixed inset-0 z-50 flex justify-end" role="presentation">
      <button
        type="button"
        data-modal-backdrop
        className="absolute inset-0 bg-black bg-opacity-40"
        aria-hidden="true"
        tabIndex={-1}
        onClick={handleClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={editing ? t("session.edit") : t("session.details")}
        tabIndex={-1}
        className="app-dialog-edge-surface relative flex h-full w-full max-w-lg flex-col bg-white shadow-xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 className="text-base font-semibold text-gray-900">
            {editing ? t("session.edit") : t("session.details")}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t("session.closeDetails")}
            className="rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            ×
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isPending ? (
            <div className="space-y-3">
              <div className="h-4 w-2/3 animate-pulse rounded bg-gray-200" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-gray-200" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-gray-200" />
            </div>
          ) : isNotFound ? (
            <p className="text-sm text-gray-600">
              {timetableDetailNotFound()}
            </p>
          ) : isError || !data ? (
            <>
              <p className="text-sm text-gray-600">{mapTimetableError(error)}</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="mt-3 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                {t("session.retry")}
              </button>
            </>
          ) : editing ? (
            <ScheduledSessionForm
              mode="edit"
              session={data}
              anchorDate={data.date}
              onClose={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                handleClose();
              }}
            />
          ) : (
            <>
              <dl className="space-y-3 text-sm">
                <DetailRow label={t("fields.subject")} value={data.subject.name} />
                {data.subject.code ? (
                  <DetailRow label={t("fields.code")} value={data.subject.code} dir="ltr" />
                ) : null}
                <DetailRow
                  label={t("fields.time")}
                  value={`${formatCivilDate(data.date)} · ${formatCivilTime(data.startTime)} – ${formatCivilTime(data.endTime)}`}
                />
                <DetailRow label={t("fields.cohort")} value={data.cohort.name} />
                <DetailRow label={t("fields.term")} value={data.term.name} />
                <DetailRow label={t("fields.academicYear")} value={data.academicYear.name} />
                <DetailRow label={t("fields.teachers")} value={summariseTeachers(data)} />
                {data.room ? <DetailRow label={t("fields.room")} value={`${data.room.name}${data.room.status === "archived" ? ` ${t("status.archivedSuffix")}` : ""}`} /> : null}
                {data.sessionType ? <DetailRow label={t("fields.sessionType")} value={`${data.sessionType.name}${data.sessionType.status === "archived" ? ` ${t("status.archivedSuffix")}` : ""}`} /> : null}
                {data.recurrenceOrigin ? <DetailRow label={t("fields.originalRecurrence")} value={`${formatCivilDate(data.recurrenceOrigin.occurrenceDate)} · ${formatCivilTime(data.recurrenceOrigin.originalStartTime)} – ${formatCivilTime(data.recurrenceOrigin.originalEndTime)}`} /> : null}
                {data.location ? (
                  <DetailRow label={t("fields.additionalLocationNote")} value={data.location} />
                ) : null}
                {data.notes ? <DetailRow label={t("fields.notes")} value={data.notes} /> : null}
                <DetailRow
                  label={t("fields.status")}
                  value={data.status === "cancelled" ? t("status.cancelled") : t("status.scheduled")}
                />
              </dl>

              {canManage ? (
                <div className="mt-6 border-t border-gray-200 pt-4">
                  {actionError ? (
                    <p className="mb-3 text-sm text-red-600" role="alert">
                      {actionError}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
                    >
                      {t("actions.edit")}
                    </button>
                    {data.status === "scheduled" ? (
                      <button
                        type="button"
                        onClick={() => setPendingAction("cancel")}
                        className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-sm font-medium text-amber-700 hover:bg-amber-50"
                      >
                        {t("actions.cancelSession")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingAction("reactivate")}
                        className="rounded-md border border-green-300 bg-white px-3 py-1.5 text-sm font-medium text-green-700 hover:bg-green-50"
                      >
                        {t("actions.reactivate")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingAction("delete")}
                      className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                    >
                      {t("actions.delete")}
                    </button>
                  </div>
                </div>
              ) : null}
              {authorization.can("attendance.record") ? (
                <div className="mt-4 border-t border-gray-200 pt-4">
                  <button type="button" onClick={() => navigate(`/timetable/sessions/${data.id}/attendance`)}
                    className="rounded-md border border-blue-300 px-3 py-1.5 text-sm font-medium text-blue-700">
                    {data.status === "cancelled" ? t("actions.viewAttendance") : t("actions.takeAttendance")}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {pendingAction && data ? (
        <SessionActionConfirmDialog
          title={
            pendingAction === "cancel"
              ? t("confirm.cancelTitle")
              : pendingAction === "reactivate"
                ? t("confirm.reactivateTitle")
                : t("confirm.deleteTitle")
          }
          message={
            pendingAction === "delete"
              ? t("confirm.deleteMessage")
              : pendingAction === "cancel"
                ? t("confirm.cancelMessage")
                : t("confirm.reactivateMessage")
          }
          confirmLabel={
            pendingAction === "cancel"
              ? t("actions.cancelSession")
              : pendingAction === "reactivate"
                ? t("actions.reactivate")
                : t("actions.delete")
          }
          destructive={pendingAction === "delete"}
          busy={actionBusy}
          onConfirm={() => void confirmAction()}
          onCancel={() => setPendingAction(null)}
        />
      ) : null}
    </div>
  );
}

function DetailRow({
  label,
  value,
  dir = "auto",
}: {
  label: string;
  value: string;
  dir?: "auto" | "ltr";
}): React.JSX.Element {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4">
      <dt className="w-32 shrink-0 font-medium text-gray-700">{label}</dt>
      <dd dir={dir} className="text-gray-900">{value}</dd>
    </div>
  );
}
