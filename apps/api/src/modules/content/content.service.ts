import { getDb } from "../../lib/db/database.js";
import type { CreateContentRequest, PatchContentRequest } from "@education-template/shared";
import type { ContentAccessPolicy } from "./content-policy.js";
import { contentRepository } from "./content.repository.js";
import { contentAttachmentRepository } from "./content-attachment.repository.js";
import {
  ContentItemNotFoundError,
  ContentItemStateInvalidError,
  ContentUrlImmutableError,
  ContentOfferingNotFoundError,
} from "./content-errors.js";
import { ConflictError } from "../../lib/errors/app-errors.js";
import { managerContentItem } from "./content-response.js";
import * as notificationService from "../notification/notification.service.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { contentItemMetadata } from "../audit-logs/audit-log.metadata.js";

async function assertOfferingActive(
  tx: Parameters<typeof contentRepository.lockOffering>[0],
  institutionId: string,
  offeringId: string,
  policy: ContentAccessPolicy,
) {
  const offering = await contentRepository.lockOffering(tx, institutionId, offeringId);
  if (!offering) throw new ContentOfferingNotFoundError();
  if (
    [offering.offeringStatus, offering.subjectStatus, offering.termStatus,
      offering.yearStatus, offering.cohortStatus].some((s) => s !== "active")
  ) {
    throw new ConflictError("Content cannot reference an inactive academic chain", "ACADEMIC_ARCHIVED_PARENT");
  }
  if (
    !policy.broad &&
    !(await contentRepository.lockTeachingAssignment(tx, institutionId, offeringId, policy.callerMembershipId))
  ) {
    throw new ContentOfferingNotFoundError();
  }
  return offering;
}

export const contentManagementService = {
  async create(
    institutionId: string,
    policy: ContentAccessPolicy,
    input: CreateContentRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      await assertOfferingActive(tx, institutionId, input.subjectOfferingId, policy);
      const id = await contentRepository.create(tx, {
        institution_id: institutionId,
        subject_offering_id: input.subjectOfferingId,
        title: input.title,
        description: input.description ?? null,
        content_type: input.contentType,
        external_url: "externalUrl" in input ? (input.externalUrl as string | null) : null,
        status: "draft",
        created_by_membership_id: policy.callerMembershipId,
        updated_by_membership_id: policy.callerMembershipId,
        created_at: now,
        updated_at: now,
      });
      const itemRow = await contentRepository.getContext(tx, institutionId, id, policy);
      if (!itemRow) throw new ContentItemNotFoundError();
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "content_item.create",
          targetEntity: "content_item",
          targetEntityId: id,
          targetLabel: input.title ?? null,
          metadata: contentItemMetadata(input.title),
        });
      }
      return managerContentItem(itemRow, null);
    });
  },

  async patch(
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
    input: PatchContentRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      const initial = await contentRepository.getContext(tx, institutionId, contentItemId, policy, true);
      if (!initial) throw new ContentItemNotFoundError();
      if (initial.status === "archived") throw new ContentItemStateInvalidError();

      if (input.externalUrl !== undefined) {
        if (initial.contentType !== "url") throw new ContentUrlImmutableError();
        if (initial.status !== "draft") throw new ContentUrlImmutableError();
      }

      const title = input.title ?? initial.title;
      const description = input.description !== undefined ? input.description : initial.description;
      const externalUrl = input.externalUrl !== undefined ? input.externalUrl : initial.externalUrl;

      const unchanged =
        title === initial.title &&
        description === initial.description &&
        externalUrl === initial.externalUrl;

      if (!unchanged) {
        await contentRepository.update(tx, institutionId, contentItemId, {
          title,
          description,
          external_url: externalUrl,
          updated_by_membership_id: policy.callerMembershipId,
          updated_at: now,
        });
      }

      const itemRow = await contentRepository.getContext(tx, institutionId, contentItemId, policy);
      if (!itemRow) throw new ContentItemNotFoundError();
      const attachment = await contentAttachmentRepository.getAttachmentContextForItem(
        tx,
        institutionId,
        contentItemId,
      );
      if (actor && !unchanged) {
        await appendAuditEvent(tx, actor, {
          action: "content_item.update",
          targetEntity: "content_item",
          targetEntityId: contentItemId,
          targetLabel: title ?? null,
          metadata: contentItemMetadata(title),
        });
      }
      return managerContentItem(itemRow, attachment ? {
        ...attachment,
        uploadExpiresAt: attachment.uploadExpiresAt instanceof Date ? attachment.uploadExpiresAt : null,
        createdAt: attachment.createdAt instanceof Date ? attachment.createdAt : now,
      } : null);
    });
  },

  async publish(
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    const outcome = await db.transaction(async (tx) => {
      const initial = await contentRepository.getContext(tx, institutionId, contentItemId, policy, true);
      if (!initial) throw new ContentItemNotFoundError();
      if (initial.status !== "draft") throw new ContentItemStateInvalidError();

      if (initial.contentType === "file") {
        const attachment = await contentAttachmentRepository.getForItem(tx, institutionId, contentItemId);
        if (!attachment || attachment.storageState !== "ready") {
          throw new ContentItemStateInvalidError("File content items require a ready attachment to publish");
        }
      }

      await contentRepository.update(tx, institutionId, contentItemId, {
        status: "published",
        updated_by_membership_id: policy.callerMembershipId,
        updated_at: now,
      });

      const itemRow = await contentRepository.getContext(tx, institutionId, contentItemId, policy);
      if (!itemRow) throw new ContentItemNotFoundError();
      const attachment = await contentAttachmentRepository.getAttachmentContextForItem(
        tx,
        institutionId,
        contentItemId,
      );
      const shouldNotify = initial.status === "draft";
      const notificationContext = shouldNotify
        ? { institutionId, subjectOfferingId: initial.subjectOfferingId, contentItemId: initial.contentItemId, contentTitle: initial.title, actorMembershipId: policy.callerMembershipId }
        : null;
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "content_item.publish",
          targetEntity: "content_item",
          targetEntityId: contentItemId,
          targetLabel: initial.title ?? null,
          metadata: contentItemMetadata(initial.title),
        });
      }
      return {
        result: managerContentItem(itemRow, attachment ? {
          ...attachment,
          uploadExpiresAt: attachment.uploadExpiresAt instanceof Date ? attachment.uploadExpiresAt : null,
          createdAt: attachment.createdAt instanceof Date ? attachment.createdAt : now,
        } : null),
        notificationContext,
      };
    });
    if (outcome.notificationContext) {
      try { await notificationService.notifyContentPublished(outcome.notificationContext); } catch { /* V1 best-effort */ }
    }
    return outcome.result;
  },

  async archive(
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      const initial = await contentRepository.getContext(tx, institutionId, contentItemId, policy, true);
      if (!initial) throw new ContentItemNotFoundError();
      if (initial.status === "archived") throw new ContentItemStateInvalidError();

      const attachment = await contentAttachmentRepository.getForItem(tx, institutionId, contentItemId, true);
      if (attachment && attachment.storageState === "pending_upload") {
        await contentAttachmentRepository.update(tx, institutionId, attachment.id, {
          storage_state: "cleanup_pending",
          updated_at: now,
        });
      }

      await contentRepository.update(tx, institutionId, contentItemId, {
        status: "archived",
        updated_by_membership_id: policy.callerMembershipId,
        updated_at: now,
      });

      const itemRow = await contentRepository.getContext(tx, institutionId, contentItemId, policy);
      if (!itemRow) throw new ContentItemNotFoundError();
      const updatedAttachment = await contentAttachmentRepository.getAttachmentContextForItem(
        tx,
        institutionId,
        contentItemId,
      );
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "content_item.archive",
          targetEntity: "content_item",
          targetEntityId: contentItemId,
          targetLabel: initial.title ?? null,
          metadata: contentItemMetadata(initial.title),
        });
      }
      return managerContentItem(itemRow, updatedAttachment ? {
        ...updatedAttachment,
        uploadExpiresAt: updatedAttachment.uploadExpiresAt instanceof Date ? updatedAttachment.uploadExpiresAt : null,
        createdAt: updatedAttachment.createdAt instanceof Date ? updatedAttachment.createdAt : now,
      } : null);
    });
  },
};
