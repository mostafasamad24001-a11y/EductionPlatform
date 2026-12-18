import { scheduledSessionRepository } from "./scheduled-session.repository.js";
import { ScheduledSessionNotFoundError } from "../../lib/errors/app-errors.js";
import type { EnrichedScheduledSession, DbExecutor } from "./scheduled-session.repository.js";
import { reconcileRecurrenceException } from "./recurrence-exception-reconciliation.js";

export function toMinutesSinceMidnight(time: string): number {
  const parts = time.split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return h * 60 + m;
}

/**
 * Reload a just-mutated session and reconcile its recurrence exception
 * (materialize-cancelled / deleted / keeps-upcoming) before returning
 * the enriched row.
 */
export async function finalizeGeneratedMutation(
  tx: DbExecutor,
  id: string,
  institutionId: string,
): Promise<EnrichedScheduledSession> {
  const current = await scheduledSessionRepository.findRawByIdForInstitutionLocked(tx, id, institutionId);
  if (!current) throw new ScheduledSessionNotFoundError();
  const teacherMap = await scheduledSessionRepository.getTeachersForSessions(tx, institutionId, [id]);
  await reconcileRecurrenceException(
    tx,
    current,
    (teacherMap.get(id) ?? []).map((teacher) => teacher.membershipId),
  );
  const enriched = await scheduledSessionRepository.findByIdForInstitution(tx, id, institutionId);
  if (!enriched) throw new ScheduledSessionNotFoundError();
  return enriched;
}
