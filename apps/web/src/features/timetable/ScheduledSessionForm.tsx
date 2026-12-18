import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { OfferingSelector } from "./OfferingSelector";
import { TeacherMultiSelect } from "./TeacherMultiSelect";
import { useScheduledSessionMutations } from "./use-scheduled-session-mutations";
import { mapTimetableMutationError } from "./timetable-mutation-error-map";
import {
  buildCreatePayload,
  buildUpdatePayload,
  membershipSetsEqual,
  type UpdateFormBaseline,
} from "./scheduled-session-form-utils";
import {
  buildScheduledSessionCreateSchema,
  buildScheduledSessionUpdateSchema,
  type ScheduledSessionScalarValues,
} from "./scheduled-session-form-schema";
import { useTeacherEligibility } from "./use-timetable-discovery";
import type {
  CreateScheduledSessionRequest,
  OfferingDiscoveryItem,
  ScheduledSessionResponse,
  UpdateScheduledSessionRequest,
} from "@education-template/shared";
import type { RoomSummary, SessionTypeSummary } from "@education-template/shared";
import { ScheduledSessionClassificationFields } from "./ScheduledSessionClassificationFields";
import {
  FormAlert,
  FormInput,
  FormTextarea,
  confirmDiscardChanges,
  setFormRootMessage,
  useCanonicalForm,
} from "@/lib/forms";

type EligibilityState = "unresolved" | "resolved" | "error";

function offeringFromSession(session: ScheduledSessionResponse): OfferingDiscoveryItem {
  return {
    subjectOfferingId: session.subjectOfferingId,
    subject: session.subject,
    cohort: session.cohort,
    term: session.term,
    academicYear: session.academicYear,
  };
}

export function ScheduledSessionForm({
  mode,
  session,
  anchorDate,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit";
  session?: ScheduledSessionResponse;
  anchorDate: string;
  onClose: () => void;
  onSaved: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const isEdit = mode === "edit";
  const offering = isEdit && session ? offeringFromSession(session) : null;
  const originalTeacherIds = isEdit
    ? (session?.teachers.map((t) => t.membershipId) ?? [])
    : [];

  const [selectedOffering, setSelectedOffering] = useState<OfferingDiscoveryItem | null>(offering);
  const [room, setRoom] = useState<RoomSummary | null>(isEdit ? (session?.room ?? null) : null);
  const [sessionType, setSessionType] = useState<SessionTypeSummary | null>(isEdit ? (session?.sessionType ?? null) : null);
  const [teacherIds, setTeacherIds] = useState<string[]>(originalTeacherIds);

  const mutations = useScheduledSessionMutations();

  const eligibility = useTeacherEligibility(
    isEdit ? (offering?.subjectOfferingId ?? "") : "",
    originalTeacherIds,
  );
  const eligibilityState: EligibilityState =
    !isEdit || originalTeacherIds.length === 0
      ? "resolved"
      : eligibility.isError
        ? "error"
        : eligibility.data
          ? "resolved"
          : "unresolved";
  const currentEligibleIds = new Set(
    eligibilityState === "resolved"
      ? (eligibility.data?.teachers.map((t) => t.membershipId) ?? [])
      : [],
  );
  const historicalIds = eligibilityState === "resolved"
    ? originalTeacherIds.filter((id) => !currentEligibleIds.has(id)) : [];
  const knownTeachers = [
    ...(session?.teachers ?? []),
    ...(eligibility.data?.teachers ?? []),
  ];

  const subjectOfferingId = isEdit ? (offering?.subjectOfferingId ?? "")
    : (selectedOffering?.subjectOfferingId ?? "");

  const defaultValues = useMemo<ScheduledSessionScalarValues>(
    () => ({
      date: isEdit ? (session?.date ?? "") : anchorDate,
      startTime: isEdit ? (session?.startTime ?? "") : "",
      endTime: isEdit ? (session?.endTime ?? "") : "",
      location: isEdit ? (session?.location ?? "") : "",
      notes: isEdit ? (session?.notes ?? "") : "",
    }),
    [isEdit, session, anchorDate],
  );

  const schema = useMemo(
    () =>
      isEdit
        ? buildScheduledSessionUpdateSchema()
        : buildScheduledSessionCreateSchema({
            subjectOfferingId,
            teacherMembershipIds: teacherIds,
            roomId: room?.id ?? null,
            sessionTypeId: sessionType?.id ?? null,
          }),
    [isEdit, subjectOfferingId, teacherIds, room, sessionType],
  );

  const form = useCanonicalForm<
    ScheduledSessionScalarValues,
    CreateScheduledSessionRequest | UpdateScheduledSessionRequest
  >({ schema, defaultValues });
  const values = form.watch();

  const busy = mutations.createSession.isPending || mutations.updateSession.isPending;
  const teacherDirty = isEdit && !membershipSetsEqual(originalTeacherIds, teacherIds);
  const retainedHistorical = teacherDirty &&
    teacherIds.some((id) => historicalIds.includes(id));

  const editBaseline: UpdateFormBaseline | null = session
    ? {
        date: session.date,
        startTime: session.startTime,
        endTime: session.endTime,
        location: session.location ?? "",
        notes: session.notes ?? "",
        status: session.status,
        teacherMembershipIds: originalTeacherIds,
        roomId: session.roomId,
        sessionTypeId: session.sessionTypeId,
      }
    : null;
  const updatePayload = editBaseline
    ? buildUpdatePayload(editBaseline, {
        date: values.date,
        startTime: values.startTime,
        endTime: values.endTime,
        location: values.location,
        notes: values.notes,
        status: session?.status ?? "scheduled",
        teacherMembershipIds: teacherIds,
        roomId: room?.id ?? null,
        sessionTypeId: sessionType?.id ?? null,
      })
    : {};
  const hasEditChanges = Object.keys(updatePayload).length > 0;
  const unsaved = form.formState.isDirty || hasEditChanges ||
    (!isEdit && (Boolean(subjectOfferingId) || teacherIds.length > 0));

  const handleOfferingChange = (offer: OfferingDiscoveryItem) => {
    setSelectedOffering(offer);
    setTeacherIds([]);
    form.clearErrors("root");
  };

  const handleCancel = () => {
    if (unsaved && !confirmDiscardChanges()) return;
    onClose();
  };

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit(async () => {
        form.clearErrors("root");
        if (isEdit) {
          if (!session?.id) return;
          if (!hasEditChanges) return;
          if (teacherDirty && eligibilityState !== "resolved") {
            setFormRootMessage(form, t("errors.eligibilityChecking"));
            return;
          }
          if (retainedHistorical) {
            setFormRootMessage(
              form,
              t("errors.historicalTeachers"),
            );
            return;
          }
          try {
            await mutations.updateSession.mutateAsync({ id: session.id, input: updatePayload });
            onSaved();
          } catch (err) {
            setFormRootMessage(form, mapTimetableMutationError(err, "update"));
          }
        } else {
          if (!subjectOfferingId) {
            setFormRootMessage(form, t("errors.selectOffering"));
            return;
          }
          try {
            const payload = buildCreatePayload(subjectOfferingId, {
              date: values.date,
              startTime: values.startTime,
              endTime: values.endTime,
              location: values.location,
              notes: values.notes,
              teacherMembershipIds: teacherIds,
              roomId: room?.id ?? null,
              sessionTypeId: sessionType?.id ?? null,
            });
            await mutations.createSession.mutateAsync(payload);
            onSaved();
          } catch (err) {
            setFormRootMessage(form, mapTimetableMutationError(err, "create"));
          }
        }
      })}
    >
      {!isEdit ? (
        <OfferingSelector
          value={selectedOffering}
          onChange={handleOfferingChange}
          disabled={busy}
        />
      ) : offering ? (
        <div>
          <p className="mb-1 block text-sm font-medium text-gray-700">{t("fields.offering")}</p>
          <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900">
            {offering.subject.name} · {offering.cohort.name} · {offering.term.name}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormInput
          form={form}
          name="date"
          label={t("fields.date")}
          type="date"
          disabled={busy}
          inputClassName="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
        />
        <div className="grid grid-cols-2 gap-3">
          <FormInput
            form={form}
            name="startTime"
            label={t("fields.startTime")}
            type="time"
            disabled={busy}
            inputClassName="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
          />
          <FormInput
            form={form}
            name="endTime"
            label={t("fields.endTime")}
            type="time"
            disabled={busy}
            inputClassName="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
          />
        </div>
      </div>

      {subjectOfferingId ? (
        <div>
          {eligibilityState === "unresolved" ? (
            <p className="mb-2 text-sm text-gray-600" aria-busy="true">
              {t("errors.eligibilityPending")}
            </p>
          ) : eligibilityState === "error" ? (
            <div className="mb-2 flex items-center gap-2 text-sm text-gray-600" role="alert">
              <span>{t("errors.eligibilityUnavailable")}</span>
              <button type="button" onClick={() => void eligibility.refetch()} className="text-blue-600 underline">
                {t("actions.retry")}
              </button>
            </div>
          ) : null}
          <TeacherMultiSelect
            subjectOfferingId={subjectOfferingId}
            value={teacherIds}
            onChange={setTeacherIds}
            disabled={busy || (isEdit && eligibilityState !== "resolved")}
            historicalIds={historicalIds}
            knownTeachers={knownTeachers}
          />
        </div>
      ) : null}

      <ScheduledSessionClassificationFields room={room} sessionType={sessionType} onRoomChange={setRoom} onSessionTypeChange={setSessionType} disabled={busy} />

      <FormInput
        form={form}
        name="location"
        label={t("fields.additionalLocationNote")}
        maxLength={255}
        disabled={busy}
        inputClassName="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
      />

      <FormTextarea
        form={form}
        name="notes"
        label={t("fields.notes")}
        maxLength={2000}
        rows={3}
        disabled={busy}
        inputClassName="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
      />

      <FormAlert form={form} className="text-sm text-red-600" />

      <div className="flex justify-end gap-2 border-t border-gray-200 pt-4">
        <button
          type="button"
          disabled={busy}
          onClick={handleCancel}
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {t("actions.cancel")}
        </button>
        <button
          type="submit"
          disabled={busy || (isEdit && !hasEditChanges)}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {busy ? t("actions.saving") : isEdit ? t("actions.saveChanges") : t("actions.createSession")}
        </button>
      </div>
    </form>
  );
}
