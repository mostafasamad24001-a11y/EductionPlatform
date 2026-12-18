import {
  listScheduledSessions,
  getScheduledSession,
} from "./scheduled-session.service.read.js";
import { createScheduledSession } from "./scheduled-session.service.create.js";
import { updateScheduledSession } from "./scheduled-session.service.update.js";
import { deleteScheduledSession } from "./scheduled-session.service.delete.js";

/**
 * Scheduled session service — business logic for session lifecycle.
 *
 * Responsibilities ONLY:
 * - List/get/create/update/delete sessions, tenant-scoped by institutionId
 * - Advisory-lock conflict prevention (cohort/teacher/room) on the
 *   transaction connection, held until commit
 * - Same-transaction audit append via ./audit-logs
 *
 * Implementation split by responsibility:
 * - ./scheduled-session.service.read.ts          list + detail
 * - ./scheduled-session.service.create.ts        create
 * - ./scheduled-session.service.update.ts        update orchestration
 * - ./scheduled-session.service.update-scheduling.ts  scheduling-affecting path
 * - ./scheduled-session.service.delete.ts        delete
 * - ./scheduled-session.validation.ts            offering/teacher write rules
 * - ./scheduled-session.mutation-utils.ts        finalize + time helpers
 *
 * Does NOT:
 * - Handle HTTP concerns (use routes)
 * - Query database directly (use repository)
 */
export const scheduledSessionService = {
  listScheduledSessions,
  getScheduledSession,
  createScheduledSession,
  updateScheduledSession,
  deleteScheduledSession,
};
