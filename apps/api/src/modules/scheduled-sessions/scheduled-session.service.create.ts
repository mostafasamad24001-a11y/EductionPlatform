import { scheduledSessionRepository, type EnrichedScheduledSession } from "./scheduled-session.repository.js";
import { getDb } from "../../lib/db/database.js";
import {
  ScheduledSessionNotFoundError,
  ScheduledSessionTimeRangeInvalidError,
  ScheduledSessionDuplicateError,
  ScheduledSessionCohortConflictError,
  ScheduledSessionTeacherConflictError,
  ScheduledSessionRoomConflictError,
  ScheduledSessionOutsideTermError,
  InstitutionMembershipNotFoundError,
  AcademicArchivedParentError,
  BadRequestError,
} from "../../lib/errors/app-errors.js";
import { requireActiveRoomLocked } from "../rooms/room.service.js";
import { roomConflictRepository } from "./room-conflict.repository.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { requireActiveSessionTypeLocked } from "../session-types/session-type.service.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { scheduledSessionMetadata } from "../audit-logs/audit-log.metadata.js";
import { toMinutesSinceMidnight } from "./scheduled-session.mutation-utils.js";
import { validateOfferingContextForWrite, validateSessionTeachers } from "./scheduled-session.validation.js";
import { publishScheduleChanged } from "../../realtime/realtime-publisher.js";

/**
 * Session creation — time/teacher-count validation, then ONE transaction:
 * offering context + active/date policy, teacher rules, room/type locks,
 * advisory locks (cohort/teacher/room domains held until commit),
 * duplicate/conflict checks, insert + teacher links + audit append.
 */
export async function createScheduledSession(
  data: {
    subjectOfferingId: string;
    date: string;
    startTime: string;
    endTime: string;
    teacherMembershipIds?: string[];
    location?: string | null;
    notes?: string | null;
    roomId?: string | null;
    sessionTypeId?: string | null;
  },
  institutionId: string,
  actor: ActorContext,
): Promise<EnrichedScheduledSession> {
  // 1. Validate time range
  const startMin = toMinutesSinceMidnight(data.startTime);
  const endMin = toMinutesSinceMidnight(data.endTime);
  if (startMin >= endMin) {
    throw new ScheduledSessionTimeRangeInvalidError();
  }

  // 2. Normalize teacher IDs
  const teacherIds = [...new Set(data.teacherMembershipIds ?? [])];
  if (teacherIds.length > 10) {
    throw new BadRequestError("Maximum 10 teachers per session", "VALIDATION_ERROR");
  }

  // 3. Load offering context + validate + write within ONE transaction.
  //    Every repository call passes `tx` so advisory locks, conflict checks,
  //    and the session/teacher writes all run on the SAME connection and the
  //    advisory locks remain held until commit.
  const db = getDb();
  const created = await db.transaction(async (tx) => {
    // 4-5. Active-reference policy + date in term bounds
    const context = await validateOfferingContextForWrite(
      tx,
      institutionId,
      data.subjectOfferingId,
      data.date,
      { enforce: true },
    );

    // 6. Validate teachers (membership active + teaching assignment)
    await validateSessionTeachers(tx, institutionId, teacherIds, data.subjectOfferingId);

    // 7. Compute lock domains
    if (data.roomId) await requireActiveRoomLocked(tx, institutionId, data.roomId);
    if (data.sessionTypeId) await requireActiveSessionTypeLocked(tx, institutionId, data.sessionTypeId);
    const lockDomains: string[] = [
      `scheduled-session:cohort:${institutionId}:${data.date}:${context.cohort.id}`,
      ...teacherIds.map(
        (tid) => `scheduled-session:teacher:${institutionId}:${data.date}:${tid}`,
      ),
      ...(data.roomId ? [`scheduled-session:room:${institutionId}:${data.date}:${data.roomId}`] : []),
    ];

    // 8. Acquire advisory locks (PostgreSQL computes hash via hashtextextended).
    //    Executed on the transaction connection â†’ held until commit.
    await scheduledSessionRepository.acquireAdvisoryLocks(tx, lockDomains);

    if (await scheduledSessionRepository.checkDuplicate(tx, institutionId, data.subjectOfferingId, data.date, data.startTime)) {
      throw new ScheduledSessionDuplicateError();
    }
    // 9. Check cohort conflict
    const cohortConflict = await scheduledSessionRepository.checkCohortConflict(
      tx,
      institutionId,
      data.subjectOfferingId,
      data.date,
      data.startTime,
      data.endTime,
      "00000000-0000-0000-0000-000000000000", // no existing session
    );
    if (cohortConflict) {
      throw new ScheduledSessionCohortConflictError();
    }

    // 10. Check teacher conflict
    if (teacherIds.length > 0) {
      const conflictingTeachers = await scheduledSessionRepository.checkTeacherConflict(
        tx,
        institutionId,
        teacherIds,
        data.date,
        data.startTime,
        data.endTime,
        "00000000-0000-0000-0000-000000000000",
      );
      if (conflictingTeachers.length > 0) {
        throw new ScheduledSessionTeacherConflictError();
      }
    }
    if (data.roomId && await roomConflictRepository.hasConflict(tx, { institutionId, roomId: data.roomId,
      date: data.date, startTime: data.startTime, endTime: data.endTime })) {
      throw new ScheduledSessionRoomConflictError();
    }

    // 11. Create session
    try {
      const session = await scheduledSessionRepository.create(tx, {
        institution_id: institutionId,
        subject_offering_id: data.subjectOfferingId,
        date: data.date,
        start_time: data.startTime,
        end_time: data.endTime,
        room_id: data.roomId ?? null,
        session_type_id: data.sessionTypeId ?? null,
        location: data.location,
        notes: data.notes,
      });

      // 12. Create teacher links
      if (teacherIds.length > 0) {
        await scheduledSessionRepository.createTeacherLinks(
          tx,
          institutionId,
          session.id,
          teacherIds,
        );
      }

      // 13. Return enriched response
      const enriched = await scheduledSessionRepository.findByIdForInstitution(
        tx,
        session.id,
        institutionId,
      );
      if (!enriched) {
        throw new Error("Failed to load created session");
      }
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "scheduled_session.create",
          targetEntity: "scheduled_session",
          targetEntityId: session.id,
          targetLabel: enriched.subject?.name ?? null,
          metadata: scheduledSessionMetadata(enriched.subject?.name ?? undefined, enriched.startTime),
        });
      }
      return enriched;
    } catch (error) {
      if (error instanceof ScheduledSessionCohortConflictError) throw error;
      if (error instanceof ScheduledSessionTeacherConflictError) throw error;
      if (error instanceof ScheduledSessionTimeRangeInvalidError) throw error;
      if (error instanceof ScheduledSessionOutsideTermError) throw error;
      if (error instanceof ScheduledSessionNotFoundError) throw error;
      if (error instanceof AcademicArchivedParentError) throw error;
      if (error instanceof InstitutionMembershipNotFoundError) throw error;
      if (error instanceof BadRequestError) throw error;
      mapPgError(error);
    }
  });

  // Published only after the transaction resolved — a conflict that aborts the
  // transaction above throws and never reaches this line.
  publishScheduleChanged({ institutionId, resourceId: created.id });
  return created;
}
