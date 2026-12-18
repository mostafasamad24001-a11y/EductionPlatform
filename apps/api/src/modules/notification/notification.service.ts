import { getDb } from "../../lib/db/database.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { NotificationNotFoundError } from "./notification-errors.js";
import * as notificationRepository from "./notification.repository.js";
import { notificationDeliveryService } from "../notification-delivery/notification-delivery.service.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { notificationMetadata } from "../audit-logs/audit-log.metadata.js";
import {
  publishNotificationCreated,
  publishNotificationUpdated,
  publishScheduleChanged,
  publishHolidayChanged,
  publishAcademicContextChanged,
} from "../../realtime/realtime-publisher.js";

// ---------------------------------------------------------------------------
// Event-specific public interfaces (exported to source domains)
// ---------------------------------------------------------------------------

export interface AssignmentPublishedContext {
  institutionId: string;
  subjectOfferingId: string;
  assignmentId: string;
  assignmentTitle: string;
  actorMembershipId: string;
}

export interface AssessmentPublishedContext {
  institutionId: string;
  subjectOfferingId: string;
  assessmentId: string;
  assessmentTitle: string;
  actorMembershipId: string;
}

export interface GradeReleasedContext {
  institutionId: string;
  subjectOfferingId: string;
  gradeItemId: string;
  gradeItemName: string;
  actorMembershipId: string;
}

export interface ContentPublishedContext {
  institutionId: string;
  subjectOfferingId: string;
  contentItemId: string;
  contentTitle: string;
  actorMembershipId: string;
}

// ---------------------------------------------------------------------------
// Private normalized create input (INTERNAL to Notifications only)
// ---------------------------------------------------------------------------

export interface NotificationCreateInput {
  institutionId: string;
  recipientMembershipIds: string[];
  eventType: string;
  title: string;
  body: string;
  targetPath: string;
  actorMembershipId: string | null;
  sourceEntityType: string;
  sourceEntityId: string;
}

export interface NotificationPostCommitEffect {
  notificationId: string;
  input: NotificationCreateInput;
}

// ---------------------------------------------------------------------------
// Normalized create helper (transaction body + post-commit step, split so the
// Prompt-6 reminder processor can commit BOTH the schedule state and the
// Notification in one transaction)
// ---------------------------------------------------------------------------

/**
 * Transactional part ONLY: canonical Notification row + recipient fan-out,
 * inside a caller-owned transaction.
 *
 * Returns null for a duplicate event (the unique
 * (institution, source, event_type) constraint) or an empty recipient list —
 * both are normal outcomes, never errors and never failures.
 *
 * Prompt 6 exports this so a due reminder can commit its own state change and
 * its Notification atomically: a concurrent `cancelRemindersForSource` either
 * lands before (schedule still cancelled -> no write) or after (row already
 * materialized -> excluded), never halfway.
 */
export async function writeNotificationInTransaction(
  tx: DbExecutor,
  input: NotificationCreateInput,
): Promise<string | null> {
  if (input.recipientMembershipIds.length === 0) return null;

  const notificationId = await notificationRepository.insertNotification(
    tx,
    input.institutionId,
    input.eventType,
    input.title,
    input.body,
    input.targetPath,
    input.actorMembershipId,
    input.sourceEntityType,
    input.sourceEntityId,
  );

  if (!notificationId) return null; // duplicate event — no fan-out

  await notificationRepository.insertRecipients(
    tx,
    input.institutionId,
    notificationId,
    input.recipientMembershipIds,
  );

  return notificationId;
}

/**
 * Post-commit effects: realtime hint + delivery orchestration.
 *
 * Emitted only after the transaction resolved — a rolled-back fan-out never
 * reaches a subscriber, and delivery only ever observes committed rows.
 * Realtime is a hint and delivery orchestration is best-effort: neither can
 * fail or roll back the domain event (delivery != domain).
 *
 * Prompt 6: shared by the normal producers and the reminder processor.
 */
export function runPostCommitNotificationEffects(
  notificationId: string,
  input: NotificationCreateInput,
  worker = false,
): void {
  publishNotificationCreated({
    institutionId: input.institutionId,
    resourceId: notificationId,
    targetMembershipIds: input.recipientMembershipIds,
  });

  // Prompt 5 — post-commit delivery orchestration: DB-backed idempotent (one
  // intent per notification+channel), so a repeat after a crash re-converges
  // without duplicate sends. Suppressed preferences and missing destinations
  // produce NO intent — they are not errors. Prompt 6 schedules retries from
  // committed intent state; this call itself never retries.
  try {
    void notificationDeliveryService
      .orchestrateDelivery(getDb(), notificationId, {
        institutionId: input.institutionId,
        worker,
      })
      .catch(() => undefined);
  } catch {
    // getDb() failing synchronously must not fail the domain event either.
  }
}

export function runNotificationPostCommitEffect(effect: NotificationPostCommitEffect): void {
  runPostCommitNotificationEffects(effect.notificationId, effect.input);
}

/**
 * Canonical Notification creation (every V1 producer uses this path).
 * Prompt 6: returns the id when a row was created, null for
 * duplicate-event / no-recipient — callers that must KNOW (reminder
 * materialization) rely on that distinction.
 */
async function createNotification(
  input: NotificationCreateInput,
): Promise<string | null> {
  if (input.recipientMembershipIds.length === 0) return null;

  const db = getDb();
  let createdNotificationId: string | null = null;

  await db.transaction(async (tx) => {
    createdNotificationId = await writeNotificationInTransaction(tx, input);
  });

  if (createdNotificationId !== null) {
    runPostCommitNotificationEffects(createdNotificationId, input);
  }

  return createdNotificationId;
}

// ---------------------------------------------------------------------------
// User-facing read operations
// ---------------------------------------------------------------------------

export async function list(
  institutionId: string,
  membershipId: string,
  query: { limit: number; offset: number; unreadOnly: boolean },
) {
  const db = getDb();
  return notificationRepository.listNotifications(
    db,
    institutionId,
    membershipId,
    query.limit,
    query.offset,
    query.unreadOnly,
  );
}

export async function unreadCount(institutionId: string, membershipId: string) {
  const db = getDb();
  return notificationRepository.getUnreadCount(db, institutionId, membershipId);
}

export async function markOneRead(
  institutionId: string,
  membershipId: string,
  notificationId: string,
  actor: ActorContext,
) {
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const markResult = await notificationRepository.markOneRead(tx, institutionId, membershipId, notificationId);
    if (markResult?.changed && actor) {
      await appendAuditEvent(tx, actor, {
        action: "notification.mark_read",
        targetEntity: "notification",
        targetEntityId: notificationId,
        targetLabel: null,
        metadata: notificationMetadata(),
      });
    }
    return markResult;
  });

  if (!result) {
    throw new NotificationNotFoundError(notificationId);
  }

  if (result.changed) {
    publishNotificationUpdated({
      institutionId,
      resourceId: notificationId,
      targetMembershipIds: [membershipId],
    });
  }

  return { readAt: result.readAt };
}

export async function markAllRead(institutionId: string, membershipId: string, actor: ActorContext) {
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const count = await notificationRepository.markAllRead(tx, institutionId, membershipId);
    if (count.updatedCount > 0 && actor) {
      await appendAuditEvent(tx, actor, {
        action: "notification.mark_all_read",
        targetEntity: "notification",
        targetEntityId: null,
        targetLabel: null,
        metadata: notificationMetadata(),
      });
    }
    return count;
  });

  if (result.updatedCount > 0) {
    publishNotificationUpdated({
      institutionId,
      resourceId: null,
      targetMembershipIds: [membershipId],
    });
  }

  return result;
}

// ---------------------------------------------------------------------------
// Event-specific public methods (called by source-domain services)
// ---------------------------------------------------------------------------

export async function notifyAssignmentPublished(ctx: AssignmentPublishedContext): Promise<void> {
  const recipients = await notificationRepository.resolveEligibleRecipients(
    getDb(),
    ctx.institutionId,
    ctx.subjectOfferingId,
  );

  await createNotification({
    institutionId: ctx.institutionId,
    recipientMembershipIds: recipients,
    eventType: "assignment_published",
    title: `New assignment: ${ctx.assignmentTitle}`,
    body: "A new assignment has been published.",
    targetPath: `/assignments/${encodeURIComponent(ctx.assignmentId)}`,
    actorMembershipId: ctx.actorMembershipId,
    sourceEntityType: "assignment",
    sourceEntityId: ctx.assignmentId,
  });
}

export async function notifyAssessmentPublished(ctx: AssessmentPublishedContext): Promise<void> {
  const recipients = await notificationRepository.resolveEligibleRecipients(
    getDb(),
    ctx.institutionId,
    ctx.subjectOfferingId,
  );

  await createNotification({
    institutionId: ctx.institutionId,
    recipientMembershipIds: recipients,
    eventType: "assessment_published",
    title: `New assessment: ${ctx.assessmentTitle}`,
    body: "A new assessment has been published.",
    targetPath: `/assessments/${encodeURIComponent(ctx.assessmentId)}`,
    actorMembershipId: ctx.actorMembershipId,
    sourceEntityType: "assessment",
    sourceEntityId: ctx.assessmentId,
  });
}

export async function notifyGradeReleased(ctx: GradeReleasedContext): Promise<void> {
  const recipients = await notificationRepository.resolveEligibleRecipients(
    getDb(),
    ctx.institutionId,
    ctx.subjectOfferingId,
  );

  await createNotification({
    institutionId: ctx.institutionId,
    recipientMembershipIds: recipients,
    eventType: "grade_released",
    title: `Grade released: ${ctx.gradeItemName}`,
    body: "Your grade is now available.",
    targetPath: `/grades/${encodeURIComponent(ctx.subjectOfferingId)}`,
    actorMembershipId: ctx.actorMembershipId,
    sourceEntityType: "grade_item",
    sourceEntityId: ctx.gradeItemId,
  });
}

export async function notifyContentPublished(ctx: ContentPublishedContext): Promise<void> {
  const recipients = await notificationRepository.resolveEligibleRecipients(
    getDb(),
    ctx.institutionId,
    ctx.subjectOfferingId,
  );

  await createNotification({
    institutionId: ctx.institutionId,
    recipientMembershipIds: recipients,
    eventType: "content_published",
    title: `New learning material: ${ctx.contentTitle}`,
    body: "New learning material is available.",
    targetPath: `/academic/content/${encodeURIComponent(ctx.contentItemId)}`,
    actorMembershipId: ctx.actorMembershipId,
    sourceEntityType: "content",
    sourceEntityId: ctx.contentItemId,
  });
}

/** Emit change events for schedule/calendar/holiday/academic context changes. */
export async function notifyScheduleChanged(institutionId: string, resourceId: string): Promise<void> {
  publishScheduleChanged({ institutionId, resourceId });
}

export async function notifyHolidayChanged(institutionId: string, resourceId: string): Promise<void> {
  publishHolidayChanged({ institutionId, resourceId });
}

export async function notifyAcademicContextChanged(institutionId: string, resourceId: string): Promise<void> {
  publishAcademicContextChanged({ institutionId, resourceId });
}

// ---------------------------------------------------------------------------
// Prompt 4 — Attendance alert -> notification bridge (typed producer)
// ---------------------------------------------------------------------------

export interface AttendanceAlertNotificationContext {
  institutionId: string;
  /** Prompt-3 alert id — becomes the dedupe source (attendance_alert). */
  alertId: string;
  /** Server-resolved recipients from the alert wiring (never client input). */
  recipientMembershipIds: string[];
  eventType: "attendance risk alert" | "attendance threshold alert";
  title: string;
  body: string;
  targetPath: string;
  actorMembershipId?: string;
}

/**
 * Maps a Prompt-3 attendance alert to its Prompt-4 notification.
 *  - Does NOT recompute risk: no attendance policy, threshold, or read-side
 *    query is consulted here — the caller passes the already-evaluated alert.
 *  - Does NOT resolve recipients: the wiring caller passes server-resolved
 *    membership ids (no invented recipients).
 *  - Dedupes through the DB unique (institution, source, event) constraint:
 *    reprocessing the same alert never fans out a second notification.
 *  - External delivery runs post-commit via Prompt-5 orchestration; this
 *    type is MANDATORY in the registry (preference opt-outs do not apply).
 *  - Invoked explicitly by the alert wiring — this module never reaches into
 *    Prompt 3's verified sync path on its own.
 */
export async function notifyAttendanceAlert(
  ctx: AttendanceAlertNotificationContext,
): Promise<void> {
  await createNotification({
    institutionId: ctx.institutionId,
    recipientMembershipIds: ctx.recipientMembershipIds,
    eventType: ctx.eventType,
    title: ctx.title,
    body: ctx.body,
    targetPath: ctx.targetPath,
    actorMembershipId: ctx.actorMembershipId ?? null,
    sourceEntityType: "attendance_alert",
    sourceEntityId: ctx.alertId,
  });
}

// ---------------------------------------------------------------------------
// Support V2 (Phase 8, Prompt 7) - typed support producers
// ---------------------------------------------------------------------------

/**
 * Support notification content is deliberately minimal (absolute rule):
 * the case reference plus a safe static summary. Message bodies, internal
 * notes, requester contact data and attachment URLs NEVER enter a payload.
 * Each producer resolves its own recipients server-side; the reply author is
 * never notified of their own action.
 */

export interface SupportCaseCreatedContext {
  institutionId: string;
  caseId: string;
  caseNumber: string;
  /** Server-derived requester (the case creator). */
  requesterMembershipId: string;
  actorMembershipId: string;
}

async function supportCaseCreatedInput(
  executor: DbExecutor,
  ctx: SupportCaseCreatedContext,
): Promise<NotificationCreateInput> {
  const staff = await notificationRepository.resolvePermissionRecipients(
    executor,
    ctx.institutionId,
    "support.cases.manage",
  );
  return {
    institutionId: ctx.institutionId,
    recipientMembershipIds: staff.filter((id) => id !== ctx.requesterMembershipId),
    eventType: "support_case_created",
    title: `New support case: ${ctx.caseNumber}`,
    body: "A new support case has been opened.",
    targetPath: `/admin/support/${encodeURIComponent(ctx.caseId)}`,
    actorMembershipId: ctx.actorMembershipId,
    sourceEntityType: "support_case",
    sourceEntityId: ctx.caseId,
  };
}

export async function writeSupportCaseCreatedNotificationInTransaction(
  tx: DbExecutor,
  ctx: SupportCaseCreatedContext,
): Promise<NotificationPostCommitEffect | null> {
  const input = await supportCaseCreatedInput(tx, ctx);
  const notificationId = await writeNotificationInTransaction(tx, input);
  return notificationId ? { notificationId, input } : null;
}

/** Case created -> notify institutional support staff (never the requester). */
export async function notifySupportCaseCreated(
  ctx: SupportCaseCreatedContext,
): Promise<void> {
  await createNotification(await supportCaseCreatedInput(getDb(), ctx));
}

export interface SupportCaseReplyContext {
  institutionId: string;
  caseId: string;
  caseNumber: string;
  /** The PUBLIC message id - one notification per logical reply. */
  messageId: string;
  authorMembershipId: string;
  /** Server-classified reply direction. Internal notes never reach here. */
  authorKind: "requester" | "support";
  requesterMembershipId: string;
}

async function supportCaseReplyInput(
  executor: DbExecutor,
  ctx: SupportCaseReplyContext,
): Promise<NotificationCreateInput> {
  let recipientMembershipIds: string[];
  let targetPath: string;
  let body: string;

  if (ctx.authorKind === "support") {
    recipientMembershipIds = await notificationRepository.resolveActiveMembershipRecipients(
      executor,
      ctx.institutionId,
      [ctx.requesterMembershipId],
    );
    targetPath = `/support/${encodeURIComponent(ctx.caseId)}`;
    body = "Your support case has a new reply.";
  } else {
    const staff = await notificationRepository.resolvePermissionRecipients(
      executor,
      ctx.institutionId,
      "support.cases.manage",
    );
    recipientMembershipIds = staff.filter((id) => id !== ctx.authorMembershipId);
    targetPath = `/admin/support/${encodeURIComponent(ctx.caseId)}`;
    body = "A support case has a new reply from the requester.";
  }

  return {
    institutionId: ctx.institutionId,
    recipientMembershipIds,
    eventType: "support_case_reply",
    title: `New reply on support case: ${ctx.caseNumber}`,
    body,
    targetPath,
    actorMembershipId: ctx.authorMembershipId,
    sourceEntityType: "support_message",
    sourceEntityId: ctx.messageId,
  };
}

export async function writeSupportCaseReplyNotificationInTransaction(
  tx: DbExecutor,
  ctx: SupportCaseReplyContext,
): Promise<NotificationPostCommitEffect | null> {
  const input = await supportCaseReplyInput(tx, ctx);
  const notificationId = await writeNotificationInTransaction(tx, input);
  return notificationId ? { notificationId, input } : null;
}

/**
 * Public reply -> notify the counterparty:
 *  - support author  -> requester;
 *  - requester author -> institutional support staff (minus the author).
 * Internal notes NEVER call this method (no requester leak by construction).
 */
export async function notifySupportCaseReply(
  ctx: SupportCaseReplyContext,
): Promise<void> {
  await createNotification(await supportCaseReplyInput(getDb(), ctx));
}

export interface SupportCaseStatusChangedContext {
  institutionId: string;
  caseId: string;
  caseNumber: string;
  /** The status-history row id - one notification per logical transition. */
  historyId: string;
  toStatus: "open" | "in_progress" | "resolved" | "closed";
  actorMembershipId: string;
  requesterMembershipId: string;
}

async function supportCaseStatusChangedInput(
  executor: DbExecutor,
  ctx: SupportCaseStatusChangedContext,
): Promise<NotificationCreateInput> {
  const recipientMembershipIds = ctx.requesterMembershipId === ctx.actorMembershipId
    ? []
    : await notificationRepository.resolveActiveMembershipRecipients(
        executor,
        ctx.institutionId,
        [ctx.requesterMembershipId],
      );
  return {
    institutionId: ctx.institutionId,
    recipientMembershipIds,
    eventType: "support_case_status_changed",
    title:
      ctx.toStatus === "resolved"
        ? `Support case resolved: ${ctx.caseNumber}`
        : `Support case reopened: ${ctx.caseNumber}`,
    body:
      ctx.toStatus === "resolved"
        ? "Your support case has been resolved."
        : "Your support case has been reopened.",
    targetPath: `/support/${encodeURIComponent(ctx.caseId)}`,
    actorMembershipId: ctx.actorMembershipId,
    sourceEntityType: "support_status",
    sourceEntityId: ctx.historyId,
  };
}

export async function writeSupportCaseStatusChangedNotificationInTransaction(
  tx: DbExecutor,
  ctx: SupportCaseStatusChangedContext,
): Promise<NotificationPostCommitEffect | null> {
  const input = await supportCaseStatusChangedInput(tx, ctx);
  const notificationId = await writeNotificationInTransaction(tx, input);
  return notificationId ? { notificationId, input } : null;
}

/**
 * Status change -> notify the REQUESTER only for the requester-meaningful
 * transitions (resolved + reopened). The Support service decides which
 * transitions qualify; this producer never notifies staff and never carries
 * internal detail.
 */
export async function notifySupportCaseStatusChanged(
  ctx: SupportCaseStatusChangedContext,
): Promise<void> {
  await createNotification(await supportCaseStatusChangedInput(getDb(), ctx));
}

// Re-export context types for source domains
export type {
  AssignmentPublishedContext as NotificationAssignmentPublishedContext,
  AssessmentPublishedContext as NotificationAssessmentPublishedContext,
  GradeReleasedContext as NotificationGradeReleasedContext,
  ContentPublishedContext as NotificationContentPublishedContext,
};
