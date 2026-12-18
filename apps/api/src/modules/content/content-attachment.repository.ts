import { and, eq, sql } from "drizzle-orm";
import { content_attachments } from "@education-template/database";
import type { NewContentAttachment } from "@education-template/database";
import type { DbExecutor } from "../../lib/db/db-executor.js";

export interface AttachmentRow extends Record<string, unknown> {
  id: string;
  contentItemId: string;
  institutionId: string;
  subjectOfferingId: string;
  objectKey: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  contentSha256?: string | null;
  storageState: "pending_upload" | "ready" | "cleanup_pending";
  uploadExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AttachmentContext extends Record<string, unknown> {
  attachmentId: string;
  contentItemId: string;
  institutionId: string;
  subjectOfferingId: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  objectKey: string;
  contentSha256?: string | null;
  storageState: "pending_upload" | "ready" | "cleanup_pending";
  uploadExpiresAt: Date | null;
  createdAt: Date;
}

const date = (value: Date | string | null): Date | null =>
  value === null ? null : value instanceof Date ? value : new Date(value);

function normalizeAttachmentRow(row: AttachmentRow): AttachmentRow {
  return {
    ...row,
    uploadExpiresAt: date(row.uploadExpiresAt),
    createdAt: date(row.createdAt)!,
    updatedAt: date(row.updatedAt)!,
  };
}

function normalizeAttachmentContext(row: AttachmentContext): AttachmentContext {
  return {
    ...row,
    uploadExpiresAt: date(row.uploadExpiresAt),
    createdAt: date(row.createdAt)!,
  };
}

export const contentAttachmentRepository = {
  async getForItem(
    db: DbExecutor,
    institutionId: string,
    contentItemId: string,
    lock = false,
  ): Promise<AttachmentRow | null> {
    const lockSql = lock ? sql.raw("FOR UPDATE OF ca") : sql.raw("");
    const rows = await db.execute<AttachmentRow>(sql`
      SELECT ca.id, ca.content_item_id AS "contentItemId", ca.institution_id AS "institutionId",
        ca.subject_offering_id AS "subjectOfferingId", ca.object_key AS "objectKey",
        ca.original_filename AS "originalFilename", ca.mime_type AS "mimeType",
        ca.byte_size AS "byteSize", ca.content_sha256 AS "contentSha256",
        ca.storage_state AS "storageState",
        ca.upload_expires_at AS "uploadExpiresAt",
        ca.created_at AS "createdAt", ca.updated_at AS "updatedAt"
      FROM content_attachments ca
      WHERE ca.institution_id = ${institutionId} AND ca.content_item_id = ${contentItemId}
      ${lockSql}
    `);
    return rows[0] ? normalizeAttachmentRow(rows[0]) : null;
  },

  async getById(
    db: DbExecutor,
    institutionId: string,
    attachmentId: string,
    lock = false,
  ): Promise<AttachmentRow | null> {
    const lockSql = lock ? sql.raw("FOR UPDATE OF ca") : sql.raw("");
    const rows = await db.execute<AttachmentRow>(sql`
      SELECT ca.id, ca.content_item_id AS "contentItemId", ca.institution_id AS "institutionId",
        ca.subject_offering_id AS "subjectOfferingId", ca.object_key AS "objectKey",
        ca.original_filename AS "originalFilename", ca.mime_type AS "mimeType",
        ca.byte_size AS "byteSize", ca.content_sha256 AS "contentSha256",
        ca.storage_state AS "storageState",
        ca.upload_expires_at AS "uploadExpiresAt",
        ca.created_at AS "createdAt", ca.updated_at AS "updatedAt"
      FROM content_attachments ca
      WHERE ca.institution_id = ${institutionId} AND ca.id = ${attachmentId}
      ${lockSql}
    `);
    return rows[0] ? normalizeAttachmentRow(rows[0]) : null;
  },

  async getAttachmentContextForItem(
    db: DbExecutor,
    institutionId: string,
    contentItemId: string,
  ): Promise<AttachmentContext | null> {
    const rows = await db.execute<AttachmentContext>(sql`
      SELECT ca.id AS "attachmentId", ca.content_item_id AS "contentItemId",
        ca.institution_id AS "institutionId", ca.subject_offering_id AS "subjectOfferingId",
        ca.object_key AS "objectKey", ca.original_filename AS "originalFilename",
        ca.mime_type AS "mimeType", ca.byte_size AS "byteSize",
        ca.content_sha256 AS "contentSha256", ca.storage_state AS "storageState",
        ca.upload_expires_at AS "uploadExpiresAt", ca.created_at AS "createdAt"
      FROM content_attachments ca
      WHERE ca.institution_id = ${institutionId} AND ca.content_item_id = ${contentItemId}
    `);
    return rows[0] ? normalizeAttachmentContext(rows[0]) : null;
  },

  async listExpiredPendingCleanup(
    db: DbExecutor,
    asOf: Date,
    limit: number,
  ): Promise<AttachmentRow[]> {
    const rows = await db.execute<AttachmentRow>(sql`
      SELECT ca.id, ca.content_item_id AS "contentItemId", ca.institution_id AS "institutionId",
        ca.subject_offering_id AS "subjectOfferingId", ca.object_key AS "objectKey",
        ca.original_filename AS "originalFilename", ca.mime_type AS "mimeType",
        ca.byte_size AS "byteSize", ca.content_sha256 AS "contentSha256",
        ca.storage_state AS "storageState",
        ca.upload_expires_at AS "uploadExpiresAt",
        ca.created_at AS "createdAt", ca.updated_at AS "updatedAt"
      FROM content_attachments ca
      WHERE ca.storage_state IN ('pending_upload', 'cleanup_pending')
        AND ca.upload_expires_at IS NOT NULL
        AND ca.upload_expires_at <= ${asOf.toISOString()}
      ORDER BY ca.upload_expires_at ASC, ca.created_at ASC, ca.id ASC
      LIMIT ${limit}
    `);
    return rows.map(normalizeAttachmentRow);
  },

  async create(db: DbExecutor, value: NewContentAttachment): Promise<string> {
    const rows = await db
      .insert(content_attachments)
      .values(value)
      .returning({ id: content_attachments.id });
    return rows[0]!.id;
  },

  async update(
    db: DbExecutor,
    institutionId: string,
    id: string,
    values: Partial<NewContentAttachment>,
  ): Promise<void> {
    await db
      .update(content_attachments)
      .set(values)
      .where(and(eq(content_attachments.institution_id, institutionId), eq(content_attachments.id, id)));
  },

  async delete(db: DbExecutor, institutionId: string, id: string): Promise<void> {
    await db
      .delete(content_attachments)
      .where(and(eq(content_attachments.institution_id, institutionId), eq(content_attachments.id, id)));
  },
};

