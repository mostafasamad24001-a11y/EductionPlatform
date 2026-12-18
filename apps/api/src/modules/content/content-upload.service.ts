import { getDb } from "../../lib/db/database.js";
import type { CreateContentAttachmentReservationRequest } from "@education-template/shared";
import { STORAGE_SIGNED_WRITE_TTL_SECONDS } from "@education-template/database";
import type { ContentAccessPolicy } from "./content-policy.js";
import { contentRepository } from "./content.repository.js";
import { contentAttachmentRepository } from "./content-attachment.repository.js";
import { contentStorageAdapter } from "./content-storage.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  ContentItemNotFoundError,
  ContentItemStateInvalidError,
  ContentAttachmentExistsError,
  ContentUploadExpiredError,
  ContentUploadStateInvalidError,
  ContentUploadSizeMismatchError,
  ContentStorageObjectMissingError,
  ContentUploadTypeMismatchError,
  ContentStorageUnavailableError,
} from "./content-errors.js";
import { contentAttachmentReservation, contentAttachmentConfirm } from "./content-response.js";
import type { ContentItemRow } from "./content.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { contentAttachmentMetadata } from "../audit-logs/audit-log.metadata.js";
import { contentFileSignatureMatches } from "./content-file-signature.js";
import { normalizeContentFilename } from "./content-filename.js";

async function loadItemForUpload(
  db: DbExecutor,
  institutionId: string,
  contentItemId: string,
  policy: ContentAccessPolicy,
): Promise<ContentItemRow> {
  const item = await contentRepository.getContext(db, institutionId, contentItemId, policy, true);
  if (!item) throw new ContentItemNotFoundError();
  return {
    id: item.contentItemId,
    institutionId: item.institutionId,
    subjectOfferingId: item.subjectOfferingId,
    title: item.title,
    description: item.description,
    contentType: item.contentType,
    externalUrl: item.externalUrl,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

async function cleanupPendingAttachment(
  institutionId: string,
  contentItemId: string,
  attachmentId: string,
  objectKey: string,
  uploadExpiresAt: Date | null,
): Promise<void> {
  if (!uploadExpiresAt || uploadExpiresAt > new Date()) {
    throw new ContentUploadStateInvalidError();
  }
  try {
    await contentStorageAdapter.deleteObject(objectKey);
  } catch {
    // Keep the cleanup_pending database row so an operator or a later retry
    // can reconcile it; never erase the only reference to a possible object.
    throw new ContentStorageUnavailableError();
  }

  await getDb().transaction(async (tx) => {
    const current = await contentAttachmentRepository.getForItem(
      tx,
      institutionId,
      contentItemId,
      true,
    );
    if (current?.id === attachmentId && current.storageState === "cleanup_pending") {
      await contentAttachmentRepository.delete(tx, institutionId, attachmentId);
    }
  });
}

export const contentUploadService = {
  /**
   * Operator-only reconciliation for expired content upload metadata.
   * Dry-run is the default; execution only deletes DB-tracked keys whose
   * signed-write capability has expired, and keeps rows on storage/DB failure.
   */
  async cleanupExpiredAttachments(options: { dryRun?: boolean; limit?: number } = {}) {
    const limit = options.limit ?? 100;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
      throw new Error("Cleanup limit must be an integer between 1 and 500.");
    }
    const db = getDb();
    const candidates = await contentAttachmentRepository.listExpiredPendingCleanup(
      db,
      new Date(),
      limit,
    );
    if (options.dryRun !== false) {
      return { dryRun: true, examined: candidates.length, removed: 0, failed: 0, skipped: 0 };
    }

    let removed = 0;
    let failed = 0;
    let skipped = 0;
    for (const candidate of candidates) {
      const cleanup = await db.transaction(async (tx) => {
        const current = await contentAttachmentRepository.getById(
          tx,
          candidate.institutionId,
          candidate.id,
          true,
        );
        if (
          !current ||
          !current.uploadExpiresAt ||
          current.uploadExpiresAt > new Date() ||
          (current.storageState !== "pending_upload" && current.storageState !== "cleanup_pending")
        ) {
          return null;
        }
        if (current.storageState === "pending_upload") {
          await contentAttachmentRepository.update(tx, current.institutionId, current.id, {
            storage_state: "cleanup_pending",
            updated_at: new Date(),
          });
        }
        return current;
      });
      if (!cleanup) {
        skipped++;
        continue;
      }
      try {
        await cleanupPendingAttachment(
          cleanup.institutionId,
          cleanup.contentItemId,
          cleanup.id,
          cleanup.objectKey,
          cleanup.uploadExpiresAt,
        );
        removed++;
      } catch {
        failed++;
      }
    }
    return { dryRun: false, examined: candidates.length, removed, failed, skipped };
  },

  async reserveAttachment(
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
    input: CreateContentAttachmentReservationRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const preparation = await db.transaction(async (tx) => {
      const item = await loadItemForUpload(tx, institutionId, contentItemId, policy);
      if (item.contentType !== "file") throw new ContentItemStateInvalidError();
      if (item.status !== "draft") throw new ContentItemStateInvalidError();

      const existing = await contentAttachmentRepository.getForItem(tx, institutionId, contentItemId, true);
      if (!existing) return { subjectOfferingId: item.subjectOfferingId, cleanup: null };
      if (existing.storageState === "ready") throw new ContentAttachmentExistsError();
      if (
        existing.storageState === "pending_upload" &&
        (!existing.uploadExpiresAt || existing.uploadExpiresAt > new Date())
      ) {
        throw new ContentAttachmentExistsError();
      }
      if (
        existing.storageState === "cleanup_pending" &&
        (!existing.uploadExpiresAt || existing.uploadExpiresAt > new Date())
      ) {
        throw new ContentAttachmentExistsError();
      }
      if (existing.storageState === "pending_upload") {
        await contentAttachmentRepository.update(tx, institutionId, existing.id, {
          storage_state: "cleanup_pending",
          updated_at: new Date(),
        });
      }
      return {
        subjectOfferingId: item.subjectOfferingId,
        cleanup: {
          id: existing.id,
          objectKey: existing.objectKey,
          uploadExpiresAt: existing.uploadExpiresAt,
        },
      };
    });

    if (preparation.cleanup) {
      await cleanupPendingAttachment(
        institutionId,
        contentItemId,
        preparation.cleanup.id,
        preparation.cleanup.objectKey,
        preparation.cleanup.uploadExpiresAt,
      );
    }

    const filename = normalizeContentFilename(input.originalFilename, input.mimeType);
    const objectKey = contentStorageAdapter.createObjectKey(
      institutionId,
      preparation.subjectOfferingId,
      contentItemId,
      crypto.randomUUID(),
      input.mimeType,
    );

    // Persist the reservation BEFORE issuing any capability. A crash between
    // signing and inserting used to leave an object with no metadata row and
    // no cleanup record; now the only possible orphan window is an expired
    // pending row that the reconciler already knows how to resolve.
    const provisionalExpiry = new Date(
      Date.now() + STORAGE_SIGNED_WRITE_TTL_SECONDS * 1000,
    );
    const attachmentId = await db.transaction(async (tx) => {
      const item = await loadItemForUpload(tx, institutionId, contentItemId, policy);
      if (item.contentType !== "file" || item.status !== "draft") {
        throw new ContentItemStateInvalidError();
      }
      const existing = await contentAttachmentRepository.getForItem(tx, institutionId, contentItemId, true);
      if (existing) throw new ContentAttachmentExistsError();

      const id = await contentAttachmentRepository.create(tx, {
        institution_id: institutionId,
        subject_offering_id: item.subjectOfferingId,
        content_item_id: contentItemId,
        original_filename: filename,
        mime_type: input.mimeType,
        byte_size: input.byteSize,
        object_key: objectKey,
        storage_state: "pending_upload",
        upload_expires_at: provisionalExpiry,
        created_at: new Date(),
        updated_at: new Date(),
      });

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "content_attachment.create",
          targetEntity: "content_attachment",
          targetEntityId: id,
          targetLabel: filename,
          metadata: contentAttachmentMetadata(filename, input.mimeType),
        });
      }
      return id;
    });

    // Issue the short-lived capability outside a transaction. The database
    // stores only its expiration, never the signed URL itself.
    let signedResult;
    try {
      signedResult = await contentStorageAdapter.createSignedUploadUrl(
        objectKey,
        input.mimeType,
        input.byteSize,
      );
    } catch {
      // No capability was returned to the client, so no object can exist.
      // Make the row immediately reconcilable rather than blocking re-reserve.
      await db.transaction(async (tx) => {
        await contentAttachmentRepository.update(tx, institutionId, attachmentId, {
          storage_state: "cleanup_pending",
          upload_expires_at: new Date(0),
          updated_at: new Date(),
        });
      }).catch(() => undefined);
      throw new ContentStorageUnavailableError();
    }

    await db.transaction(async (tx) => {
      await contentAttachmentRepository.update(tx, institutionId, attachmentId, {
        upload_expires_at: new Date(signedResult.expiresAt),
        updated_at: new Date(),
      });
    });

    return contentAttachmentReservation(attachmentId, signedResult);
  },

  async confirmAttachment(
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
    actor: ActorContext,
  ) {
    const db = getDb();
    const initialItem = await contentRepository.getContext(db, institutionId, contentItemId, policy);
    if (!initialItem) throw new ContentItemNotFoundError();
    if (initialItem.contentType !== "file") throw new ContentItemStateInvalidError();
    if (initialItem.status !== "draft") {
      const cleanup = await db.transaction(async (tx) => {
        const item = await contentRepository.getContext(tx, institutionId, contentItemId, policy, true);
        if (!item) throw new ContentItemNotFoundError();
        const locked = await contentAttachmentRepository.getForItem(tx, institutionId, contentItemId, true);
        if (!locked) return null;
        if (locked.storageState === "pending_upload") {
          await contentAttachmentRepository.update(tx, institutionId, locked.id, {
            storage_state: "cleanup_pending",
            updated_at: new Date(),
          });
        }
        return (
          (locked.storageState === "pending_upload" || locked.storageState === "cleanup_pending") &&
          locked.uploadExpiresAt !== null &&
          locked.uploadExpiresAt <= new Date()
        )
          ? { id: locked.id, objectKey: locked.objectKey, uploadExpiresAt: locked.uploadExpiresAt }
          : null;
      });
      if (cleanup) {
        await cleanupPendingAttachment(
          institutionId,
          contentItemId,
          cleanup.id,
          cleanup.objectKey,
          cleanup.uploadExpiresAt,
        );
      }
      throw new ContentItemStateInvalidError();
    }

    const attachment = await contentAttachmentRepository.getForItem(
      db,
      institutionId,
      contentItemId,
    );
    if (!attachment) throw new ContentItemNotFoundError();

    if (attachment.storageState === "cleanup_pending") {
      if (!attachment.uploadExpiresAt || attachment.uploadExpiresAt > new Date()) {
        throw new ContentUploadStateInvalidError();
      }
      await cleanupPendingAttachment(
        institutionId,
        contentItemId,
        attachment.id,
        attachment.objectKey,
        attachment.uploadExpiresAt,
      );
      throw new ContentUploadStateInvalidError();
    }
    if (attachment.storageState !== "pending_upload") {
      throw new ContentUploadStateInvalidError();
    }

    const now = new Date();
    if (attachment.uploadExpiresAt && attachment.uploadExpiresAt <= now) {
      const cleanup = await db.transaction(async (tx) => {
        const item = await contentRepository.getContext(tx, institutionId, contentItemId, policy, true);
        if (!item) throw new ContentItemNotFoundError();
        const locked = await contentAttachmentRepository.getForItem(tx, institutionId, contentItemId, true);
        if (
          locked?.id === attachment.id &&
          locked.storageState === "pending_upload" &&
          locked.uploadExpiresAt &&
          locked.uploadExpiresAt <= new Date()
        ) {
          await contentAttachmentRepository.update(tx, institutionId, locked.id, {
            storage_state: "cleanup_pending",
            updated_at: new Date(),
          });
          return {
            id: locked.id,
            objectKey: locked.objectKey,
            uploadExpiresAt: locked.uploadExpiresAt,
          };
        }
        return null;
      });
      if (cleanup) {
        await cleanupPendingAttachment(
          institutionId,
          contentItemId,
          cleanup.id,
          cleanup.objectKey,
          cleanup.uploadExpiresAt,
        );
      }
      throw new ContentUploadExpiredError();
    }

    let integrity;
    try {
      integrity = await contentStorageAdapter.readObjectIntegrity(
        attachment.objectKey,
        attachment.byteSize,
      );
    } catch {
      throw new ContentStorageUnavailableError();
    }
    if (!integrity) throw new ContentStorageObjectMissingError();
    const signatureMatches = contentFileSignatureMatches(attachment.mimeType, integrity.prefix);

    const outcome = await db.transaction(async (tx) => {
      const item = await contentRepository.getContext(tx, institutionId, contentItemId, policy, true);
      if (!item) throw new ContentItemNotFoundError();
      const locked = await contentAttachmentRepository.getForItem(tx, institutionId, contentItemId, true);
      if (!locked) throw new ContentItemNotFoundError();

      const markForCleanup = async (reason: "item_state" | "expired" | "size" | "type" | "state") => {
        if (locked.storageState === "pending_upload") {
          await contentAttachmentRepository.update(tx, institutionId, locked.id, {
            storage_state: "cleanup_pending",
            updated_at: new Date(),
          });
        }
        return {
          kind: "cleanup" as const,
          id: locked.id,
          objectKey: locked.objectKey,
          uploadExpiresAt: locked.uploadExpiresAt,
          reason,
        };
      };

      if (item.status !== "draft") {
        return markForCleanup("item_state");
      }
      if (locked.uploadExpiresAt && locked.uploadExpiresAt <= new Date()) {
        return markForCleanup("expired");
      }
      if (locked.storageState !== "pending_upload") {
        if (locked.storageState === "cleanup_pending") return markForCleanup("state");
        return { kind: "state" as const };
      }
      if (integrity.byteSize !== locked.byteSize) {
        return markForCleanup("size");
      }
      if (
        (integrity.contentType !== undefined && integrity.contentType !== locked.mimeType) ||
        !signatureMatches
      ) {
        return markForCleanup("type");
      }

      await contentAttachmentRepository.update(tx, institutionId, locked.id, {
        storage_state: "ready",
        content_sha256: integrity.sha256,
        updated_at: new Date(),
      });

      const updatedAttachment = await contentAttachmentRepository.getById(tx, institutionId, locked.id);
      if (!updatedAttachment) throw new ContentItemNotFoundError();
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "content_attachment.confirm",
          targetEntity: "content_attachment",
          targetEntityId: locked.id,
          targetLabel: locked.originalFilename ?? null,
          metadata: contentAttachmentMetadata(locked.originalFilename, locked.mimeType),
        });
      }
      return { kind: "ready" as const, response: contentAttachmentConfirm(updatedAttachment) };
    });

    if (outcome.kind === "ready") return outcome.response;
    if (outcome.kind === "state") throw new ContentUploadStateInvalidError();

    if (outcome.uploadExpiresAt && outcome.uploadExpiresAt <= new Date()) {
      await cleanupPendingAttachment(
        institutionId,
        contentItemId,
        outcome.id,
        outcome.objectKey,
        outcome.uploadExpiresAt,
      );
    }
    switch (outcome.reason) {
      case "item_state":
        throw new ContentItemStateInvalidError();
      case "expired":
        throw new ContentUploadExpiredError();
      case "size":
        throw new ContentUploadSizeMismatchError();
      case "type":
        throw new ContentUploadTypeMismatchError();
      case "state":
        throw new ContentUploadStateInvalidError();
    }
    throw new ContentUploadStateInvalidError();
  },
};

