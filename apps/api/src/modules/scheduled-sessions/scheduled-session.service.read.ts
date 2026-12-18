import { scheduledSessionRepository, type EnrichedScheduledSession } from "./scheduled-session.repository.js";
import {
  ScheduledSessionNotFoundError,
  ScheduledSessionDateRangeMissingError,
  ScheduledSessionDateRangeExceedsMaxError,
  ScheduledSessionDateRangeInvalidError,
  ScheduledSessionDateRangeConflictError,
} from "../../lib/errors/app-errors.js";

/**
 * Scheduled session read paths — list with date-window policy and
 * tenant/caller-scoped detail lookup. No writes, no audit.
 */
export async function listScheduledSessions(
  institutionId: string,
  filters: {
    date?: string;
    dateFrom?: string;
    dateTo?: string;
    subjectOfferingId?: string;
    academicCohortId?: string;
    teacherMembershipId?: string;
    status?: "scheduled" | "cancelled";
    limit: number;
    offset: number;
  },
  callerMembershipId?: string,
  hasManagePermission?: boolean,
): Promise<{ sessions: EnrichedScheduledSession[]; hasMore: boolean }> {
  // Validate date window
  const { date, dateFrom, dateTo } = filters;
  if (!date && !(dateFrom && dateTo)) {
    throw new ScheduledSessionDateRangeMissingError();
  }
  if (date && (dateFrom || dateTo)) {
    throw new ScheduledSessionDateRangeConflictError();
  }
  if (dateFrom && !dateTo) {
    throw new ScheduledSessionDateRangeMissingError();
  }
  if (!dateFrom && dateTo) {
    throw new ScheduledSessionDateRangeMissingError();
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new ScheduledSessionDateRangeInvalidError();
  }
  if (dateFrom && dateTo) {
    const from = new Date(dateFrom);
    const to = new Date(dateTo);
    const diffDays = Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 89) {
      throw new ScheduledSessionDateRangeExceedsMaxError();
    }
  }

  const sessions = await scheduledSessionRepository.listForInstitution(
    institutionId,
    filters,
    callerMembershipId,
    hasManagePermission,
  );

  const hasMore = sessions.length > filters.limit;
  return { sessions: sessions.slice(0, filters.limit), hasMore };
}

/**
 * Get one session, optionally caller-scoped when lacking manage permission.
 */
export async function getScheduledSession(
  id: string,
  institutionId: string,
  callerMembershipId?: string,
  hasManagePermission?: boolean,
): Promise<EnrichedScheduledSession> {
  let session: EnrichedScheduledSession | null;

  if (hasManagePermission || !callerMembershipId) {
    session = await scheduledSessionRepository.findByIdForInstitution(undefined, id, institutionId);
  } else {
    session = await scheduledSessionRepository.findByIdForInstitutionScoped(
      id,
      institutionId,
      callerMembershipId,
    );
  }

  if (!session) {
    throw new ScheduledSessionNotFoundError();
  }
  return session;
}
