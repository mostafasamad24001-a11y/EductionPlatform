import { getDb } from "../../lib/db/database.js";
import type {
  CreateSupportCaseRequest,
  AddSupportReplyRequest,
  ListOwnSupportCasesQuery,
  SupportCaseDetail,
  SupportCaseListResponse,
  SupportCaseStatus,
  SupportMessage,
  SupportAttachmentSummary,
  RequesterSupportTimelineListResponse,
} from "@education-template/shared";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import { supportCaseAuditMetadata } from "../audit-logs/audit-log.metadata.js";
import * as notificationService from "../notification/notification.service.js";
import { supportRepository } from "./support.repository.js";
import {
  supportAttachmentsService,
  withCanonicalAttachmentCompensation,
} from "./support-attachments.service.js";
import {
  toRequesterDetail,
  toRequesterSummary,
  toAttachmentDto,
  toRequesterTimelineEvent,
  type SupportCaseRow,
} from "./support-response.js";
import { canReplyOnStatus } from "./support-policy.js";
import {
  SupportCaseNotFoundError,
  SupportCaseClosedError,
  SupportAttachmentNotFoundError,
} from "./support-errors.js";

/**
 * Support V2 requester-facing service (Phase 8, Prompt 7).
 *
 * Ownership rule: a case is visible to its requester ONLY through the server-
 * derived membership id — a caller-supplied id never appears in any query.
 * A case belonging to a same-tenant peer resolves to the same 404 as a
 * non-existent case (anti-enumeration).
 */

async function loadRequesterCase(
  tx: Parameters<typeof supportRepository.findCaseWithRequester>[0],
  institutionId: string,
  caseId: string,
): Promise<SupportCaseRow> {
  const row = await supportRepository.findCaseWithRequester(tx, institutionId, caseId);
  if (!row) throw new SupportCaseNotFoundError();
  return row as SupportCaseRow;
}

/**
 * Shared public-reply append (requester AND staff authorship).
 *
 * The authoritative authorization happens INSIDE the transaction under a
 * row lock, so a reply can never slip past a concurrent close: the lock
 * serializes the reply against status commands, and the closed-state block
 * is re-checked against the locked row.
 */
export async function appendPublicReply(params: {
  institutionId: string;
  caseId: string;
  requesterMembershipId: string;
  authorMembershipId: string;
  authorKind: "requester" | "support";
  input: AddSupportReplyRequest;
  actor: ActorContext;
}): Promise<{ messageId: string }> {
  const { institutionId, caseId, authorMembershipId, authorKind, input, actor } = params;
  const db = getDb();
  const refs = input.attachmentRefs ?? [];

  const outcome = await withCanonicalAttachmentCompensation(async (trackFinalized) =>
    db.transaction(async (tx) => {
      const locked = await supportRepository.findCaseForUpdate(tx, institutionId, caseId);
      if (!locked) throw new SupportCaseNotFoundError();
      // A requester author must own the case; a staff author is authorized by
      // the staff route's permission guard. Neither can be forged here.
      if (authorKind === "requester" && locked.requesterMembershipId !== authorMembershipId) {
        throw new SupportCaseNotFoundError();
      }
      if (!canReplyOnStatus(locked.status as SupportCaseStatus)) throw new SupportCaseClosedError();

      const now = new Date();
      const messageId = await supportRepository.insertMessage(tx, {
        institution_id: institutionId,
        case_id: caseId,
        author_membership_id: authorMembershipId,
        visibility: "public",
        body: input.message,
        created_at: now,
      });
      const attachmentRows = await supportAttachmentsService.finalizeToMessage(
        institutionId,
        caseId,
        messageId,
        refs,
      );
      trackFinalized(attachmentRows);
      await supportRepository.insertAttachments(tx, attachmentRows);
      await supportRepository.touchLastActivity(tx, institutionId, caseId, now);
      await appendAuditEvent(tx, actor, {
        action: "support_case.reply",
        targetEntity: "support_case",
        targetEntityId: caseId,
        targetLabel: locked.caseNumber,
        metadata: supportCaseAuditMetadata({
          caseNumber: locked.caseNumber,
          attachmentCount: attachmentRows.length,
        }),
      });
      const notificationEffect = await notificationService.writeSupportCaseReplyNotificationInTransaction(
        tx,
        {
          institutionId,
          caseId,
          caseNumber: locked.caseNumber,
          messageId,
          authorMembershipId,
          authorKind,
          requesterMembershipId: locked.requesterMembershipId,
        },
      );
      return { messageId, notificationEffect };
    }),
  );

  // The canonical notification and recipient rows committed atomically with
  // the public reply. Only realtime/delivery orchestration is post-commit.
  if (outcome.notificationEffect) {
    try {
      notificationService.runNotificationPostCommitEffect(outcome.notificationEffect);
    } catch {
      /* best-effort side effects never hide the committed reply */
    }
  }

  return outcome;
}

export const supportCaseService = {
  async create(
    institutionId: string,
    input: CreateSupportCaseRequest,
    actor: ActorContext,
  ): Promise<SupportCaseDetail> {
    const db = getDb();
    const refs = input.attachmentRefs ?? [];
    const outcome = await withCanonicalAttachmentCompensation(async (trackFinalized) =>
      db.transaction(async (tx) => {
        const now = new Date();
        const caseNumber = await supportRepository.nextCaseNumber(tx, institutionId);
        const caseId = await supportRepository.insertCase(tx, {
          institution_id: institutionId,
          requester_membership_id: actor.actorMembershipId,
          case_number: caseNumber,
          subject: input.subject,
          status: "open",
          version: 1,
          resolved_at: null,
          closed_at: null,
          last_activity_at: now,
          created_at: now,
          updated_at: now,
        });
        // The initial description IS the first public message (one canonical
        // conversation model; no duplicated case.description column).
        const messageId = await supportRepository.insertMessage(tx, {
          institution_id: institutionId,
          case_id: caseId,
          author_membership_id: actor.actorMembershipId,
          visibility: "public",
          body: input.message,
          created_at: now,
        });
        const attachmentRows = await supportAttachmentsService.finalizeToMessage(
          institutionId,
          caseId,
          messageId,
          refs,
        );
        trackFinalized(attachmentRows);
        await supportRepository.insertAttachments(tx, attachmentRows);
        await supportRepository.insertStatusHistory(tx, {
          institution_id: institutionId,
          case_id: caseId,
          from_status: null,
          to_status: "open",
          actor_membership_id: actor.actorMembershipId,
          occurred_at: now,
        });
        await appendAuditEvent(tx, actor, {
          action: "support_case.create",
          targetEntity: "support_case",
          targetEntityId: caseId,
          targetLabel: caseNumber,
          metadata: supportCaseAuditMetadata({
            caseNumber,
            attachmentCount: attachmentRows.length,
          }),
        });
        const notificationEffect =
          await notificationService.writeSupportCaseCreatedNotificationInTransaction(
            tx,
            {
              institutionId,
              caseId,
              caseNumber,
              requesterMembershipId: actor.actorMembershipId,
              actorMembershipId: actor.actorMembershipId,
            },
          );
        return { caseId, caseNumber, notificationEffect };
      }),
    );

    if (outcome.notificationEffect) {
      try {
        notificationService.runNotificationPostCommitEffect(outcome.notificationEffect);
      } catch {
        /* best-effort side effects never hide the committed case */
      }
    }

    return supportCaseService.getOwnDetail(
      institutionId,
      actor.actorMembershipId,
      outcome.caseId,
    );
  },

  async listOwn(
    institutionId: string,
    requesterMembershipId: string,
    query: ListOwnSupportCasesQuery,
  ): Promise<SupportCaseListResponse> {
    const db = getDb();
    const rows = await supportRepository.listOwnCases(
      db,
      institutionId,
      requesterMembershipId,
      query.status ?? null,
      query.limit,
      query.offset,
    );
    const hasMore = rows.length > query.limit;
    return {
      items: rows.slice(0, query.limit).map(toRequesterSummary),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  },

  async getOwnDetail(
    institutionId: string,
    requesterMembershipId: string,
    caseId: string,
  ): Promise<SupportCaseDetail> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const caseRow = await loadRequesterCase(tx, institutionId, caseId);
      // Anti-enumeration: a peer's case reads exactly like a missing one.
      if (caseRow.requesterMembershipId !== requesterMembershipId) {
        throw new SupportCaseNotFoundError();
      }
      const messages = await supportRepository.listPublicMessages(tx, institutionId, caseId);
      const history = await supportRepository.listStatusHistory(tx, institutionId, caseId);
      const attachments = await supportRepository.listAttachmentsForMessages(
        tx,
        institutionId,
        messages.map((m) => m.id),
      );
      return toRequesterDetail(caseRow, messages, history, attachments);
    });
  },

  /**
   * Requester case timeline (Prompt 8) — a derived read model over the
   * canonical case row, PUBLIC messages and status history. Built from the
   * same secure repository reads as the detail projection, so an internal note
   * can never enter here (it is excluded at the query layer by
   * `listPublicMessages`). Bounded + deterministic ordering. No Audit access,
   * no `support_events` duplication, no N+1 (fixed number of reads).
   */
  async getTimeline(
    institutionId: string,
    requesterMembershipId: string,
    caseId: string,
    limit: number,
    offset: number,
  ): Promise<RequesterSupportTimelineListResponse> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const caseRow = await loadRequesterCase(tx, institutionId, caseId);
      if (caseRow.requesterMembershipId !== requesterMembershipId) {
        throw new SupportCaseNotFoundError();
      }
      const page = await supportRepository.listTimelinePage(
        tx,
        institutionId,
        caseId,
        false,
        limit,
        offset,
      );
      const hasMore = page.length > limit;
      const visiblePage = page.slice(0, limit);
      const pageMessageIds = visiblePage
        .filter((event) => event.eventType === "message")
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
        const event = toRequesterTimelineEvent(row, caseRow.requesterMembershipId);
        return event.type === "message"
          ? { ...event, attachments: (byMessage.get(event.id) ?? []).map(toAttachmentDto) }
          : event;
      },
      );
      return { items, limit, offset, hasMore };
    });
  },

  async addReply(
    institutionId: string,
    requesterMembershipId: string,
    caseId: string,
    input: AddSupportReplyRequest,
    actor: ActorContext,
  ): Promise<SupportMessage> {
    const db = getDb();
    // Pre-check (anti-enumeration + ownership); appendPublicReply re-verifies
    // authoritatively under the row lock inside its transaction.
    await db.transaction(async (tx) => {
      const caseRow = await loadRequesterCase(tx, institutionId, caseId);
      if (caseRow.requesterMembershipId !== requesterMembershipId) {
        throw new SupportCaseNotFoundError();
      }
    });

    const outcome = await appendPublicReply({
      institutionId,
      caseId,
      requesterMembershipId,
      authorMembershipId: requesterMembershipId,
      authorKind: "requester",
      input,
      actor,
    });

    return db.transaction(async (tx) => {
      const rows = await supportRepository.listPublicMessages(tx, institutionId, caseId);
      const created = rows.find((row) => row.id === outcome.messageId);
      if (!created) throw new SupportCaseNotFoundError();
      const attachments = await supportRepository.listAttachmentsForMessages(
        tx,
        institutionId,
        [outcome.messageId],
      );
      return {
        id: created.id,
        author: {
          membershipId: created.authorMembershipId,
          displayName: created.authorDisplayName,
          kind: "requester" as const,
        },
        body: created.body,
        createdAt: created.createdAt.toISOString(),
        attachments: attachments.map(toAttachmentDto),
      };
    });
  },

  /**
   * Attachment access: the caller must be the case requester; the stored
   * object key is never exposed — a short-lived signed URL is minted only
   * after the authorization check, and the access itself is audited.
   */
  async attachmentAccess(
    institutionId: string,
    requesterMembershipId: string,
    caseId: string,
    messageId: string,
    attachmentId: string,
    actor: ActorContext,
  ): Promise<SupportAttachmentSummary & { url: string; expiresAt: string }> {
    const db = getDb();
    const attachment = await db.transaction(async (tx) => {
      const caseRow = await loadRequesterCase(tx, institutionId, caseId);
      if (caseRow.requesterMembershipId !== requesterMembershipId) {
        throw new SupportCaseNotFoundError();
      }
      const row = await supportRepository.findAttachmentForMessage(
        tx,
        institutionId,
        caseId,
        messageId,
        attachmentId,
        "public",
      );
      if (!row) throw new SupportAttachmentNotFoundError();
      return row;
    });

    const access = await supportAttachmentsService.signedReadAccess(attachment.objectKey, {
      sha256: attachment.contentSha256,
      byteSize: attachment.byteSize,
    });

    // Audit the privileged download (ids + counts only; the object key and
    // signed URL are deliberately never audited).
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
