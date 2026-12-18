import { getDb } from "../../lib/db/database.js";
import { scheduledSessionRepository } from "./scheduled-session.repository.js";
import {
  ScheduledSessionNotFoundError,
  ScheduledSessionHasAttendanceError,
} from "../../lib/errors/app-errors.js";
import { attendanceRepository } from "../attendance/attendance.repository.js";
import { recurrenceExceptionRepository } from "./recurrence-exception.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { publishScheduleChanged } from "../../realtime/realtime-publisher.js";

/**
 * Session deletion — refuses when attendance exists, materializes a
 * recurrence exception for generated occurrences, then deletes links
 * and the row in ONE transaction (SELECT FOR UPDATE serializes with
 * concurrent PATCH), appending the audit event on the same tx.
 */
export async function deleteScheduledSession(
  id: string,
  institutionId: string,
  actor: ActorContext,
): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    const current = await scheduledSessionRepository.findRawByIdForInstitutionLocked(
      tx,
      id,
      institutionId,
    );
    if (!current) {
      throw new ScheduledSessionNotFoundError();
    }
    const deleteTargetLabel = null;
    if (await attendanceRepository.existsForSession(tx, institutionId, id)) {
      throw new ScheduledSessionHasAttendanceError();
    }
    if (current.recurrenceRuleId && current.recurrenceOccurrenceDate) {
      await recurrenceExceptionRepository.upsert(tx, {
        institutionId,
        recurrenceRuleId: current.recurrenceRuleId,
        occurrenceDate: current.recurrenceOccurrenceDate,
        kind: "deleted",
      });
    }
    const deleted = await scheduledSessionRepository.delete(tx, id, institutionId);
    if (!deleted) {
      throw new ScheduledSessionNotFoundError();
    }
    if (actor) {
      await appendAuditEvent(tx, actor, {
        action: "scheduled_session.delete",
        targetEntity: "scheduled_session",
        targetEntityId: id,
        targetLabel: deleteTargetLabel,
        metadata: null,
      });
    }
  });

  publishScheduleChanged({ institutionId, resourceId: id });
}
