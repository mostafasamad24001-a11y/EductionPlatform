import { scheduledSessionRepository, type EnrichedScheduledSession } from "./scheduled-session.repository.js";
import { getDb } from "../../lib/db/database.js";
import { ScheduledSessionNotFoundError, AppError } from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { scheduledSessionMetadata } from "../audit-logs/audit-log.metadata.js";
import { finalizeGeneratedMutation } from "./scheduled-session.mutation-utils.js";
import {
  applySchedulingUpdate,
  type ScheduledSessionUpdateFields,
} from "./scheduled-session.service.update-scheduling.js";
import { publishScheduleChanged } from "../../realtime/realtime-publisher.js";

/**
 * Session update orchestration — ONE transaction with SELECT FOR UPDATE
 * (serializes concurrent PATCH/DELETE on the row), effective-state
 * computation, patch classification, then dispatch to the metadata-only,
 * cancellation, scheduling-affecting, or full-field fallback path.
 */
export async function updateScheduledSession(
  id: string,
  institutionId: string,
  data: ScheduledSessionUpdateFields,
  actor: ActorContext,
): Promise<EnrichedScheduledSession> {
  // All of UPDATE runs in ONE transaction so the SELECT ... FOR UPDATE row
  // lock is acquired on the transaction connection and held until commit.
  // Serializes concurrent PATCH and DELETE on the same row.
  const db = getDb();
  try {
    const updated = await db.transaction(async (tx) => {
      // 1. Lock current session (SELECT FOR UPDATE on the transaction connection)
      const current = await scheduledSessionRepository.findRawByIdForInstitutionLocked(
        tx,
        id,
        institutionId,
      );
      if (!current) {
        throw new ScheduledSessionNotFoundError();
      }

      // 2. Build final effective state
      const finalDate = data.date ?? current.date;
      const finalStartTime = data.startTime ?? current.startTime;
      const finalEndTime = data.endTime ?? current.endTime;
      const finalStatus = data.status ?? current.status;
      const finalRoomId = data.roomId !== undefined ? data.roomId : current.roomId;
      const finalSessionTypeId = data.sessionTypeId !== undefined
        ? data.sessionTypeId
        : current.sessionTypeId;
      const finalTeacherIds =
        data.teacherMembershipIds !== undefined
          ? [...new Set(data.teacherMembershipIds)]
          : undefined;

      // 3. Classify patch
      const hasTimeChanges =
        data.date !== undefined ||
        data.startTime !== undefined ||
        data.endTime !== undefined;
      const hasTeacherChange = finalTeacherIds !== undefined;
      const hasRoomChange = data.roomId !== undefined && data.roomId !== current.roomId;
      const hasSessionTypeChange = data.sessionTypeId !== undefined && data.sessionTypeId !== current.sessionTypeId;
      const isStatusChange = data.status !== undefined;
      const isReactivation =
        current.status === "cancelled" && finalStatus === "scheduled";
      const isCancellation =
        current.status === "scheduled" && finalStatus === "cancelled";

      const isMetadataOnly =
        !hasTimeChanges && !hasTeacherChange && !hasRoomChange && !hasSessionTypeChange && !isStatusChange;
      const isSchedulingAffecting =
        hasTimeChanges || hasTeacherChange || hasRoomChange || hasSessionTypeChange || isReactivation;
      const needsRoomSchedulingValidation =
        finalStatus === "scheduled" &&
        finalRoomId !== null &&
        (hasRoomChange || hasTimeChanges || isReactivation);

      // 4. Metadata-only path
      if (isMetadataOnly) {
        const updateData: {
          location?: string | null;
          notes?: string | null;
        } = {};
        if (data.location !== undefined) updateData.location = data.location;
        if (data.notes !== undefined) updateData.notes = data.notes;

        await scheduledSessionRepository.update(tx, id, institutionId, updateData);
        const enrichedMeta = await finalizeGeneratedMutation(tx, id, institutionId);
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "scheduled_session.update",
            targetEntity: "scheduled_session",
            targetEntityId: id,
            targetLabel: enrichedMeta.subject?.name ?? null,
            metadata: scheduledSessionMetadata(enrichedMeta.subject?.name ?? undefined, enrichedMeta.startTime),
          });
        }
        return enrichedMeta;
      }

      // 5. Cancellation path
      if (isCancellation && !hasTimeChanges && !hasTeacherChange && !hasRoomChange && !hasSessionTypeChange) {
        await scheduledSessionRepository.update(tx, id, institutionId, { status: "cancelled" });
        const enrichedCancel = await finalizeGeneratedMutation(tx, id, institutionId);
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "scheduled_session.update",
            targetEntity: "scheduled_session",
            targetEntityId: id,
            targetLabel: enrichedCancel.subject?.name ?? null,
            metadata: scheduledSessionMetadata(enrichedCancel.subject?.name ?? undefined, enrichedCancel.startTime),
          });
        }
        return enrichedCancel;
      }

      // 6. Scheduling-affecting path
      if (isSchedulingAffecting) {
        return applySchedulingUpdate(
          tx,
          id,
          institutionId,
          data,
          current,
          {
            finalDate,
            finalStartTime,
            finalEndTime,
            finalStatus,
            finalRoomId,
            finalSessionTypeId,
            finalTeacherIds,
            hasTimeChanges,
            hasSessionTypeChange,
            isReactivation,
            needsRoomSchedulingValidation,
          },
          actor,
        );
      }

      // If we get here, it's a cancellation with other changes (status + metadata)
      // Just update all supplied fields
      const updateData: {
        date?: string;
        start_time?: string;
        end_time?: string;
        location?: string | null;
        notes?: string | null;
        status?: "scheduled" | "cancelled";
        room_id?: string | null;
        session_type_id?: string | null;
      } = {};
      if (data.date !== undefined) updateData.date = data.date;
      if (data.startTime !== undefined) updateData.start_time = data.startTime;
      if (data.endTime !== undefined) updateData.end_time = data.endTime;
      if (data.location !== undefined) updateData.location = data.location;
      if (data.notes !== undefined) updateData.notes = data.notes;
      if (data.status !== undefined) updateData.status = data.status;
      if (data.roomId !== undefined) updateData.room_id = data.roomId;
      if (data.sessionTypeId !== undefined) updateData.session_type_id = data.sessionTypeId;

      await scheduledSessionRepository.update(tx, id, institutionId, updateData);

      const enrichedFinal = await finalizeGeneratedMutation(tx, id, institutionId);
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "scheduled_session.update",
          targetEntity: "scheduled_session",
          targetEntityId: id,
          targetLabel: enrichedFinal.subject?.name ?? null,
          metadata: scheduledSessionMetadata(enrichedFinal.subject?.name ?? undefined, enrichedFinal.startTime),
        });
      }
      return enrichedFinal;
    });

    // Published only after the transaction resolved — any abort above throws
    // out of the try and never reaches this line.
    publishScheduleChanged({ institutionId, resourceId: id });
    return updated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    mapPgError(error);
  }
}
