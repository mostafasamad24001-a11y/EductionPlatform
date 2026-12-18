import { scheduledSessionRepository, type EnrichedScheduledSession, type DbExecutor } from "./scheduled-session.repository.js";
import {
  ScheduledSessionTimeRangeInvalidError,
  ScheduledSessionDuplicateError,
  ScheduledSessionCohortConflictError,
  ScheduledSessionTeacherConflictError,
  ScheduledSessionRoomConflictError,
} from "../../lib/errors/app-errors.js";
import { requireActiveRoomLocked } from "../rooms/room.service.js";
import { roomConflictRepository } from "./room-conflict.repository.js";
import { requireActiveSessionTypeLocked } from "../session-types/session-type.service.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { scheduledSessionMetadata } from "../audit-logs/audit-log.metadata.js";
import { toMinutesSinceMidnight, finalizeGeneratedMutation } from "./scheduled-session.mutation-utils.js";
import { validateOfferingContextForWrite, validateSessionTeachers } from "./scheduled-session.validation.js";

/** PATCH body shape for scheduled session updates. */
export interface ScheduledSessionUpdateFields {
  date?: string;
  startTime?: string;
  endTime?: string;
  teacherMembershipIds?: string[];
  location?: string | null;
  notes?: string | null;
  roomId?: string | null;
  sessionTypeId?: string | null;
  status?: "scheduled" | "cancelled";
}

interface SchedulingState {
  finalDate: string;
  finalStartTime: string;
  finalEndTime: string;
  finalStatus: "scheduled" | "cancelled";
  finalRoomId: string | null;
  finalSessionTypeId: string | null;
  finalTeacherIds: string[] | undefined;
  hasTimeChanges: boolean;
  hasSessionTypeChange: boolean;
  isReactivation: boolean;
  needsRoomSchedulingValidation: boolean;
}

/**
 * Scheduling-affecting update path — runs entirely on the caller's
 * transaction: time validation, offering context + active/date policy,
 * room/type locks, teacher rules, advisory locks (domains held until
 * commit), duplicate/cohort/teacher/room conflict checks, field update,
 * optional teacher-link replacement, then recurrence reconcile + audit.
 */
export async function applySchedulingUpdate(
  tx: DbExecutor,
  id: string,
  institutionId: string,
  data: ScheduledSessionUpdateFields,
  current: { subjectOfferingId: string },
  state: SchedulingState,
  actor: ActorContext,
): Promise<EnrichedScheduledSession> {
  const {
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
  } = state;

  // Validate time range
  const startMin = toMinutesSinceMidnight(finalStartTime);
  const endMin = toMinutesSinceMidnight(finalEndTime);
  if (startMin >= endMin) {
    throw new ScheduledSessionTimeRangeInvalidError();
  }

  // Load context + active-reference policy + date in term bounds
  // (enforced only when the final state is scheduled)
  const context = await validateOfferingContextForWrite(
    tx,
    institutionId,
    current.subjectOfferingId,
    finalDate,
    { enforce: finalStatus === "scheduled" },
  );

  if (needsRoomSchedulingValidation && finalRoomId !== null) {
    await requireActiveRoomLocked(tx, institutionId, finalRoomId);
  }
  const needsTypeValidation = finalStatus === "scheduled" && finalSessionTypeId !== null &&
    (hasSessionTypeChange || hasTimeChanges || isReactivation);
  if (needsTypeValidation) {
    await requireActiveSessionTypeLocked(tx, institutionId, finalSessionTypeId);
  }

  // Validate teachers if supplied
  if (finalTeacherIds !== undefined) {
    await validateSessionTeachers(tx, institutionId, finalTeacherIds, current.subjectOfferingId);
  }

  // Compute lock domains
  const currentTeacherMap = finalTeacherIds === undefined
    ? await scheduledSessionRepository.getTeachersForSessions(tx, institutionId, [id])
    : undefined;
  const effectiveTeacherIds = finalTeacherIds ??
    (currentTeacherMap?.get(id) ?? []).map((teacher) => teacher.membershipId);
  const lockDomains: string[] = [
    `scheduled-session:cohort:${institutionId}:${finalDate}:${context.cohort.id}`,
    ...effectiveTeacherIds.map(
      (tid) => `scheduled-session:teacher:${institutionId}:${finalDate}:${tid}`,
    ),
    ...(needsRoomSchedulingValidation
      ? [`scheduled-session:room:${institutionId}:${finalDate}:${finalRoomId}`]
      : []),
  ];

  // Acquire advisory locks on the transaction connection â†’ held until commit
  await scheduledSessionRepository.acquireAdvisoryLocks(tx, lockDomains);

  // Check cohort conflict
  if (finalStatus === "scheduled") {
    if (await scheduledSessionRepository.checkDuplicate(tx, institutionId, current.subjectOfferingId,
      finalDate, finalStartTime, id)) throw new ScheduledSessionDuplicateError();
    const cohortConflict = await scheduledSessionRepository.checkCohortConflict(
      tx,
      institutionId,
      current.subjectOfferingId,
      finalDate,
      finalStartTime,
      finalEndTime,
      id,
    );
    if (cohortConflict) {
      throw new ScheduledSessionCohortConflictError();
    }
    // Check teacher conflict
    if (effectiveTeacherIds.length > 0) {
      const conflictingTeachers = await scheduledSessionRepository.checkTeacherConflict(
        tx,
        institutionId,
        effectiveTeacherIds,
        finalDate,
        finalStartTime,
        finalEndTime,
        id,
      );
      if (conflictingTeachers.length > 0) {
        throw new ScheduledSessionTeacherConflictError();
      }
    }
    if (needsRoomSchedulingValidation && finalRoomId !== null && await roomConflictRepository.hasConflict(tx, { institutionId, roomId: finalRoomId,
      date: finalDate, startTime: finalStartTime, endTime: finalEndTime, excludeId: id })) {
      throw new ScheduledSessionRoomConflictError();
    }
  }

  // Update session â€” skip if only teachers changed (no session fields)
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

  if (Object.keys(updateData).length > 0) {
    await scheduledSessionRepository.update(tx, id, institutionId, updateData);
  }

  // Replace teachers if supplied
  if (finalTeacherIds !== undefined) {
    await scheduledSessionRepository.deleteTeacherLinksForSession(tx, institutionId, id);
    if (finalTeacherIds.length > 0) {
      await scheduledSessionRepository.createTeacherLinks(
        tx,
        institutionId,
        id,
        finalTeacherIds,
      );
    }
  }

  const enrichedScheduling = await finalizeGeneratedMutation(tx, id, institutionId);
  if (actor) {
    await appendAuditEvent(tx, actor, {
      action: "scheduled_session.update",
      targetEntity: "scheduled_session",
      targetEntityId: id,
      targetLabel: enrichedScheduling.subject?.name ?? null,
      metadata: scheduledSessionMetadata(enrichedScheduling.subject?.name ?? undefined, enrichedScheduling.startTime),
    });
  }
  return enrichedScheduling;
}
