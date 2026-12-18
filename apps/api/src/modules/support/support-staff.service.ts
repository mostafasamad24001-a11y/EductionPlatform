import { getDb } from "../../lib/db/database.js";
import type {
  AddSupportInternalNoteRequest,
  AddSupportReplyRequest,
  ListSupportCasesQuery,
  StaffSupportCaseDetail,
  StaffSupportCaseListResponse,
  StaffSupportMessage,
  SupportAttachmentSummary,
  SupportCaseStatusAction,
  SupportQueueCounts,
  StaffSupportTimelineListResponse,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import { supportCaseAuditMetadata } from "../audit-logs/audit-log.metadata.js";
import * as notificationService from "../notification/notification.service.js";
import { supportRepository, type StaffQueueFilters } from "./support.repository.js";
import {
  supportAttachmentsService,
  withCanonicalAttachmentCompensation,
} from "./support-attachments.service.js";
import { appendPublicReply } from "./support-case.service.js";
import {
  toStaffDetail,
  toStaffSummary,
  toAttachmentDto,
  toStaffTimelineEvent,
  type SupportCaseRow,
} from "./support-response.js";
import {
  normalizeCaseNumberInput,
  resolveTransition,
  wantsRequesterStatusNotification,
} from "./support-policy.js";
import {
  SupportCaseNotFoundError,
  SupportInvalidTransitionError,
  SupportStaleVersionError,
  SupportAttachmentNotFoundError,
} from "./support-errors.js";
import type { SupportCaseStatus } from "@education-template/shared";

/**
 * Support V2 staff service (Phase 8, Prompt 7).
 *
 * Staff authority = the `support.cases.manage` permission, enforced by the
 * route's permission guard. Every query stays tenant-anchored: staff read
 * ONLY their institution's cases. Internal notes exist only on this side of
 * the module; the requester service can never produce one.
 */

async function loadStaffCase(
  tx: Parameters<typeof supportRepository.findCaseWithRequester>[0],
  institutionId: string,
  caseId: string,
): Promise<SupportCaseRow> {
  const row = await supportRepository.findCaseWithRequester(tx, institutionId, caseId);
  if (!row) throw new SupportCaseNotFoundError();
  return row as SupportCaseRow;
}

export const supportStaffService = {
  async listCases(
    institutionId: string,
    query: ListSupportCasesQuery,
  ): Promise<StaffSupportCaseListResponse> {
    const db = getDb();
    const filters: StaffQueueFilters = {
      status: query.status ?? null,
      q: query.q ?? null,
      // Anti-enumeration: a term that is not a plausible case number becomes
      // an exact-match miss (empty result), never an error that reveals
      // whether the number exists.
      caseNumber: query.caseNumber
        ? normalizeCaseNumberInput(query.caseNumber)
        : null,
      createdFrom: query.createdFrom ?? null,
      createdTo: query.createdTo ?? null,
      activityFrom: query.activityFrom ?? null,
      activityTo: query.activityTo ?? null,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    };
    // A provided caseNumber that normalizes to null can never match a row.
    if (query.caseNumber && filters.caseNumber === null) {
      return { items: [], limit: query.limit, offset: query.offset, hasMore: false };
    }
    const rows = await supportRepository.listStaffCases(
      db,
      institutionId,
      filters,
      query.limit,
      query.offset,
    );
    const hasMore = rows.length > query.limit;
    return {
      items: rows.slice(0, query.limit).map((row) => toStaffSummary(row as SupportCaseRow)),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  },

  /** Server-computed queue counts (GROUP BY status; same authorization). */
  async getQueueCounts(institutionId: string): Promise<SupportQueueCounts> {
    const db = getDb();
    const rows = await supportRepository.countStaffCasesByStatus(db, institutionId);
    const counts: SupportQueueCounts = {
      open: 0,
      in_progress: 0,
      resolved: 0,
      closed: 0,
      total: 0,
    };
    for (const row of rows) {
      counts[row.status] = row.count;
      counts.total += row.count;
    }
    return counts;
  },

  /**
   * Staff case timeline (Prompt 8) — a derived read model over the canonical
   * case row, messages (public + internal) and status history. Not the Audit
   * table, and no `support_events` duplication. Bounded (limit/offset),
   * deterministic ordering (occurredAt DESC, id DESC), fixed number of reads
   * (no N+1). Internal notes exist only here.
   */
  async getTimeline(
    institutionId: string,
    caseId: string,
    limit: number,
    offset: number,
  ): Promise<StaffSupportTimelineListResponse> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const caseRow = await loadStaffCase(tx, institutionId, caseId);
      const page = await supportRepository.listTimelinePage(
        tx,
        institutionId,
        caseId,
        true,
        limit,
        offset,
      );
      const hasMore = page.length > limit;
      const visiblePage = page.slice(0, limit);
      const pageMessageIds = visiblePage
        .filter((event) => event.eventType === "message" || event.eventType === "internal_note")
        .map((event) => event.id);
      const attachments = await supportRepository.listAttachmentsForMessages(
        tx,
        institutionId,
        pageMessageIds,
      );
      const byMessage = new Map<string, typeof attachments>();
      for (const a of attachments) {
        const list = byMessage.get(a.messageId) ?? [];
        list.push(a);
        byMessage.set(a.messageId, list);
      }
      const items = visiblePage.map((row) => {
        const event = toStaffTimelineEvent(row, caseRow.requesterMembershipId);
        return event.type === "message" || event.type === "internal_note"
          ? { ...event, attachments: (byMessage.get(event.id) ?? []).map(toAttachmentDto) }
          : event;
      });
      return { items, limit, offset, hasMore };
    });
  },

  async getCaseDetail(institutionId: string, caseId: string): Promise<StaffSupportCaseDetail> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const caseRow = await loadStaffCase(tx, institutionId, caseId);
      const messages = await supportRepository.listAllMessages(tx, institutionId, caseId);
      const history = await supportRepository.listStatusHistory(tx, institutionId, caseId);
      const attachments = await supportRepository.listAttachmentsForMessages(
        tx,
        institutionId,
        messages.map((m) => m.id),
      );
      return toStaffDetail(caseRow, messages, history, attachments);
    });
  },

  async addPublicReply(
    institutionId: string,
    caseId: string,
    input: AddSupportReplyRequest,
    actor: ActorContext,
  ): Promise<StaffSupportMessage> {
    const outcome = await appendPublicReply({
      institutionId,
      caseId,
      requesterMembershipId: "",
      authorMembershipId: actor.actorMembershipId,
      authorKind: "support",
      input,
      actor,
    });

    const db = getDb();
    return db.transaction(async (tx) => {
      const caseRow = await loadStaffCase(tx, institutionId, caseId);
      const rows = await supportRepository.listAllMessages(tx, institutionId, caseId);
      const created = rows.find((row) => row.id === outcome.messageId);
      if (!created) throw new SupportCaseNotFoundError();
      const attachments = await supportRepository.listAttachmentsForMessages(
        tx,
        institutionId,
        [outcome.messageId],
      );
      return {
        ...toStaffDetail(caseRow, [created], [], attachments).messages[0]!,
      };
    });
  },

  /**
   * Internal note — staff-only, never visible to the requester, allowed on
   * any case state (bookkeeping does not disturb the conversation or the
   * requester-visible activity), and it NEVER reaches the notification layer.
   */
  async addInternalNote(
    institutionId: string,
    caseId: string,
    input: AddSupportInternalNoteRequest,
    actor: ActorContext,
  ): Promise<StaffSupportMessage> {
    const db = getDb();
    const outcome = await withCanonicalAttachmentCompensation(async (trackFinalized) =>
      db.transaction(async (tx) => {
        const locked = await supportRepository.findCaseForUpdate(tx, institutionId, caseId);
        if (!locked) throw new SupportCaseNotFoundError();

        const now = new Date();
        const messageId = await supportRepository.insertMessage(tx, {
          institution_id: institutionId,
          case_id: caseId,
          author_membership_id: actor.actorMembershipId,
          visibility: "internal",
          body: input.note,
          created_at: now,
        });
        const attachmentRows = await supportAttachmentsService.finalizeToMessage(
          institutionId,
          caseId,
          messageId,
          input.attachmentRefs ?? [],
        );
        trackFinalized(attachmentRows);
        await supportRepository.insertAttachments(tx, attachmentRows);
        // Internal notes do NOT bump last_activity_at (requester-invisible).
        await appendAuditEvent(tx, actor, {
          action: "support_case.internal_note",
          targetEntity: "support_case",
          targetEntityId: caseId,
          targetLabel: locked.caseNumber,
          metadata: supportCaseAuditMetadata({
            caseNumber: locked.caseNumber,
            visibility: "internal",
            attachmentCount: attachmentRows.length,
          }),
        });
        return { messageId };
      }),
    );

    return db.transaction(async (tx) => {
      const caseRow = await loadStaffCase(tx, institutionId, caseId);
      const rows = await supportRepository.listAllMessages(tx, institutionId, caseId);
      const created = rows.find((row) => row.id === outcome.messageId);
      if (!created) throw new SupportCaseNotFoundError();
      const attachments = await supportRepository.listAttachmentsForMessages(
        tx,
        institutionId,
        [outcome.messageId],
      );
      return {
        ...toStaffDetail(caseRow, [created], [], attachments).messages[0]!,
      };
    });
  },

  /**
   * Explicit status command (start / resolve / close / reopen) with an
   * optimistic-concurrency precondition. There is no generic status PATCH:
   * the action name is the ONLY way to change status, and the transition
   * matrix is server-owned.
   */
  async applyStatusAction(
    institutionId: string,
    caseId: string,
    action: SupportCaseStatusAction,
    expectedVersion: number,
    actor: ActorContext,
  ): Promise<StaffSupportCaseDetail> {
    const db = getDb();
    const outcome = await db.transaction(async (tx) => {
      const locked = await supportRepository.findCaseForUpdate(tx, institutionId, caseId);
      if (!locked) throw new SupportCaseNotFoundError();
      if (locked.version !== expectedVersion) throw new SupportStaleVersionError();

      const current = locked.status as SupportCaseStatus;
      const to = resolveTransition(action, current);
      if (!to) {
        throw new SupportInvalidTransitionError(
          `Cannot ${action} a support case in status '${current}'`,
        );
      }

      const now = new Date();
      // Timestamp semantics (server-owned):
      //   start   -> nothing else changes (both stay null);
      //   resolve -> resolved_at = now;
      //   close   -> closed_at = now, resolved_at PRESERVED (unset fields are
      //              not written, so the resolve timestamp survives);
      //   reopen  -> both cleared.
      const patch =
        action === "resolve"
          ? { status: to, resolved_at: now, closed_at: null, updated_at: now }
          : action === "close"
            ? { status: to, closed_at: now, updated_at: now }
            : action === "reopen"
              ? { status: to, resolved_at: null, closed_at: null, updated_at: now }
              : { status: to, updated_at: now };

      const applied = await supportRepository.casUpdateStatus(
        tx,
        institutionId,
        caseId,
        expectedVersion,
        patch,
      );
      if (!applied) throw new SupportStaleVersionError();

      const historyId = await supportRepository.insertStatusHistory(tx, {
        institution_id: institutionId,
        case_id: caseId,
        from_status: current,
        to_status: to,
        actor_membership_id: actor.actorMembershipId,
        occurred_at: now,
      });

      await appendAuditEvent(tx, actor, {
        action: "support_case.status_change",
        targetEntity: "support_case",
        targetEntityId: caseId,
        targetLabel: locked.caseNumber,
        metadata: supportCaseAuditMetadata({
          caseNumber: locked.caseNumber,
          fromStatus: current,
          toStatus: to,
        }),
      });

      const notificationEffect = wantsRequesterStatusNotification(to)
        ? await notificationService.writeSupportCaseStatusChangedNotificationInTransaction(
            tx,
            {
              institutionId,
              caseId,
              caseNumber: locked.caseNumber,
              historyId,
              toStatus: to,
              actorMembershipId: actor.actorMembershipId,
              requesterMembershipId: locked.requesterMembershipId,
            },
          )
        : null;
      return { notificationEffect };
    });

    if (outcome.notificationEffect) {
      try {
        notificationService.runNotificationPostCommitEffect(outcome.notificationEffect);
      } catch {
        /* best-effort — domain success stands */
      }
    }

    return supportStaffService.getCaseDetail(institutionId, caseId);
  },

  /**
   * Staff attachment access — same rules as the requester path: authorization
   * first, short-lived signed URL second, object key never exposed, access
   * audited.
   */
  async attachmentAccess(
    institutionId: string,
    caseId: string,
    messageId: string,
    attachmentId: string,
    actor: ActorContext,
  ): Promise<SupportAttachmentSummary & { url: string; expiresAt: string }> {
    const db = getDb();
    const attachment = await db.transaction(async (tx) => {
      await loadStaffCase(tx, institutionId, caseId);
      const row = await supportRepository.findAttachmentForMessage(
        tx,
        institutionId,
        caseId,
        messageId,
        attachmentId,
      );
      if (!row) throw new SupportAttachmentNotFoundError();
      return row;
    });

    const access = await supportAttachmentsService.signedReadAccess(attachment.objectKey, {
      sha256: attachment.contentSha256,
      byteSize: attachment.byteSize,
    });

    await db.transaction(async (tx) => {
      await appendAuditEvent(tx, actor, {
        action: "support_case.attachment_access",
        targetEntity: "support_case",
        targetEntityId: caseId,
        metadata: supportCaseAuditMetadata({ attachmentCount: 1 }),
      });
    });

    return {
      id: attachment.id,
      originalFilename: attachment.originalFilename,
      contentType: attachment.contentType,
      byteSize: attachment.byteSize,
      createdAt: attachment.createdAt.toISOString(),
      url: access.url,
      expiresAt: access.expiresAt,
    };
  },
};
