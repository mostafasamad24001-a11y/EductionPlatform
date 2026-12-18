import { getDb } from "../../lib/db/database.js";
import type {
  ListStudentOfferingsQuery,
  ListManagementOfferingsQuery,
  ListStudentContentQuery,
  ListManagementContentQuery,
} from "@education-template/shared";
import type { ContentAccessPolicy } from "./content-policy.js";
import {
  ContentIntegrityMismatchError,
  ContentItemNotFoundError,
  ContentStorageObjectMissingError,
  ContentStorageUnavailableError,
} from "./content-errors.js";
import {
  contentAttachmentRepository,
  type AttachmentRow,
} from "./content-attachment.repository.js";
import { contentStorageAdapter } from "./content-storage.js";
import {
  studentContentOfferingSummary,
  managerContentOfferingSummary,
  managementContentItemSummary,
  studentContentItemSummary,
  studentContentItemDetail,
  contentDownload,
  managerContentItemFromRows,
} from "./content-response.js";
import type { ContentItemRow } from "./content.repository.js";
import {
  assertOfferingAccessible,
  assertStudentEnrolled,
  loadAccessibleItem,
  loadStudentAccessibleItem,
} from "./content-read-helpers.js";
import { sql } from "drizzle-orm";

function literalContainsPattern(value: string): string {
  const escaped = value.replace(/[!%_]/g, (character) => `!${character}`);
  return `%${escaped}%`;
}

/**
 * Fail closed before minting a download capability: a ready row with a stored
 * digest must still resolve to exactly those bytes. Local providers report a
 * generic content type, so type is not re-checked here; size and SHA-256 are.
 */
async function assertStoredIntegrity(attachment: AttachmentRow): Promise<void> {
  const expectedHash = attachment.contentSha256;
  if (!expectedHash) return;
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
  if (integrity.byteSize !== attachment.byteSize || integrity.sha256 !== expectedHash) {
    throw new ContentIntegrityMismatchError();
  }
}

export const contentManagementReadService = {
  async listOfferings(
    institutionId: string,
    policy: ContentAccessPolicy,
    query: ListManagementOfferingsQuery,
  ) {
    const db = getDb();
    const limitPlusOne = query.limit + 1;
    const rows = await db.execute<{
      subjectOfferingId: string;
      subjectName: string;
      termName: string;
      totalCount: string;
      draftCount: string;
      publishedCount: string;
      archivedCount: string;
    }>(sql`
      SELECT so.id AS "subjectOfferingId", sub.name AS "subjectName", t.name AS "termName",
        COUNT(ci.id) AS "totalCount",
        COUNT(ci.id) FILTER (WHERE ci.status = 'draft') AS "draftCount",
        COUNT(ci.id) FILTER (WHERE ci.status = 'published') AS "publishedCount",
        COUNT(ci.id) FILTER (WHERE ci.status = 'archived') AS "archivedCount"
      FROM subject_offerings so
      JOIN subjects sub ON sub.institution_id = so.institution_id AND sub.id = so.subject_id
      JOIN academic_terms t ON t.institution_id = so.institution_id AND t.id = so.academic_term_id
      LEFT JOIN content_items ci ON ci.institution_id = so.institution_id AND ci.subject_offering_id = so.id
      WHERE so.institution_id = ${institutionId}
        AND (${policy.broad} OR EXISTS (
          SELECT 1 FROM teaching_assignments ta
          WHERE ta.institution_id = so.institution_id
            AND ta.subject_offering_id = so.id
            AND ta.institution_membership_id = ${policy.callerMembershipId}
        ))
      GROUP BY so.id, sub.name, t.name
      ORDER BY MIN(sub.name) ASC, MIN(t.name) ASC, so.id
      LIMIT ${limitPlusOne}
       OFFSET ${query.offset}
    `);

    const hasMore = rows.length > query.limit;
    const offerings = rows.slice(0, query.limit).map((r) =>
      managerContentOfferingSummary({
        subjectOfferingId: r.subjectOfferingId,
        subjectName: r.subjectName,
        termName: r.termName,
        totalCount: Number(r.totalCount),
        draftCount: Number(r.draftCount),
        publishedCount: Number(r.publishedCount),
        archivedCount: Number(r.archivedCount),
      }),
    );
    return { offerings, limit: query.limit, offset: query.offset, hasMore };
  },

  async listItems(
    institutionId: string,
    offeringId: string,
    policy: ContentAccessPolicy,
    query: ListManagementContentQuery,
  ) {
    await assertOfferingAccessible(institutionId, offeringId, policy);
    const db = getDb();
    const limitPlusOne = query.limit + 1;
    const statusFilter = query.status ? sql`AND ci.status = ${query.status}` : sql``;

    const rows = await db.execute<ContentItemRow>(sql`
      SELECT ci.id, ci.subject_offering_id AS "subjectOfferingId", ci.title, ci.description,
        ci.content_type AS "contentType", ci.external_url AS "externalUrl",
        ci.status, ci.created_at AS "createdAt", ci.updated_at AS "updatedAt"
      FROM content_items ci
      WHERE ci.institution_id = ${institutionId}
        AND ci.subject_offering_id = ${offeringId}
        ${statusFilter}
      ORDER BY ci.created_at DESC, ci.id DESC
      LIMIT ${limitPlusOne}
       OFFSET ${query.offset}
    `);

    const hasMore = rows.length > query.limit;
    const items = rows.slice(0, query.limit).map((r) =>
      managementContentItemSummary({
        ...r,
        createdAt: r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt),
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt : new Date(r.updatedAt),
      }),
    );
    return { items, limit: query.limit, offset: query.offset, hasMore };
  },

  async getDetail(
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
  ) {
    const itemRow = await loadAccessibleItem(institutionId, contentItemId, policy);
    const attachment = await contentAttachmentRepository.getAttachmentContextForItem(
      getDb(),
      institutionId,
      contentItemId,
    );
    return managerContentItemFromRows(itemRow, attachment ? {
      id: attachment.attachmentId,
      originalFilename: attachment.originalFilename,
      mimeType: attachment.mimeType,
      byteSize: attachment.byteSize,
      storageState: attachment.storageState,
      uploadExpiresAt: attachment.uploadExpiresAt instanceof Date ? attachment.uploadExpiresAt : null,
      createdAt: attachment.createdAt instanceof Date ? attachment.createdAt : new Date(),
    } : null);
  },

  async download(
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
  ) {
    const itemRow = await loadAccessibleItem(institutionId, contentItemId, policy);
    if (itemRow.contentType !== "file") throw new ContentItemNotFoundError();
    const attachment = await contentAttachmentRepository.getForItem(
      getDb(),
      institutionId,
      contentItemId,
    );
    if (!attachment || attachment.storageState !== "ready") {
      throw new ContentItemNotFoundError();
    }
    await assertStoredIntegrity(attachment);
    const result = await contentStorageAdapter.createSignedDownloadUrl(attachment.objectKey);
    return contentDownload(result, attachment);
  },
};

export const contentStudentReadService = {
  async listOfferings(
    institutionId: string,
    membershipId: string,
    query: ListStudentOfferingsQuery,
  ) {
    const db = getDb();
    const limitPlusOne = query.limit + 1;
    const rows = await db.execute<{
      subjectOfferingId: string;
      subjectName: string;
      termName: string;
      publishedCount: string;
    }>(sql`
      SELECT so.id AS "subjectOfferingId", sub.name AS "subjectName", t.name AS "termName",
        COUNT(ci.id) AS "publishedCount"
      FROM subject_offerings so
      JOIN subjects sub ON sub.institution_id = so.institution_id AND sub.id = so.subject_id
      JOIN academic_terms t ON t.institution_id = so.institution_id AND t.id = so.academic_term_id
      JOIN offering_enrollments oe ON oe.institution_id = so.institution_id
        AND oe.subject_offering_id = so.id
        AND oe.institution_membership_id = ${membershipId}
        AND oe.status IN ('active', 'completed')
      LEFT JOIN content_items ci ON ci.institution_id = so.institution_id
        AND ci.subject_offering_id = so.id
        AND ci.status = 'published'
      WHERE so.institution_id = ${institutionId}
      GROUP BY so.id, sub.name, t.name
      ORDER BY MIN(sub.name) ASC, MIN(t.name) ASC, so.id
      LIMIT ${limitPlusOne}
       OFFSET ${query.offset}
    `);

    const hasMore = rows.length > query.limit;
    const offerings = rows.slice(0, query.limit).map((r) =>
      studentContentOfferingSummary({
        subjectOfferingId: r.subjectOfferingId,
        subjectName: r.subjectName,
        termName: r.termName,
        publishedCount: Number(r.publishedCount),
      }),
    );
    return { offerings, limit: query.limit, offset: query.offset, hasMore };
  },

  async listItems(
    institutionId: string,
    offeringId: string,
    membershipId: string,
    query: ListStudentContentQuery,
  ) {
    await assertStudentEnrolled(institutionId, offeringId, membershipId);
    const db = getDb();
    const limitPlusOne = query.limit + 1;
    const contentTypeFilter = query.contentType
      ? sql`AND ci.content_type = ${query.contentType}`
      : sql``;
    const searchPattern = query.q ? literalContainsPattern(query.q) : null;
    const searchFilter = searchPattern
      ? sql`AND (
          ci.title ILIKE ${searchPattern} ESCAPE '!'
          OR COALESCE(ci.description, '') ILIKE ${searchPattern} ESCAPE '!'
        )`
      : sql``;
    const rows = await db.execute<ContentItemRow>(sql`
      SELECT ci.id, ci.subject_offering_id AS "subjectOfferingId", ci.title, ci.description,
        ci.content_type AS "contentType", ci.external_url AS "externalUrl",
        ci.status, ci.created_at AS "createdAt", ci.updated_at AS "updatedAt"
      FROM content_items ci
      WHERE ci.institution_id = ${institutionId}
        AND ci.subject_offering_id = ${offeringId}
        AND ci.status = 'published'
        ${contentTypeFilter}
        ${searchFilter}
      ORDER BY ci.created_at DESC, ci.id DESC
      LIMIT ${limitPlusOne}
      OFFSET ${query.offset}
    `);

    const hasMore = rows.length > query.limit;
    const items = rows.slice(0, query.limit).map((r) =>
      studentContentItemSummary({
        ...r,
        createdAt: r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt),
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt : new Date(r.updatedAt),
      }),
    );
    return { items, limit: query.limit, offset: query.offset, hasMore };
  },

  async getDetail(
    institutionId: string,
    contentItemId: string,
    membershipId: string,
  ) {
    const row = await loadStudentAccessibleItem(institutionId, contentItemId, membershipId);
    return studentContentItemDetail(row);
  },

  async download(
    institutionId: string,
    contentItemId: string,
    membershipId: string,
  ) {
    const row = await loadStudentAccessibleItem(institutionId, contentItemId, membershipId);
    if (row.contentType !== "file") throw new ContentItemNotFoundError();
    const attachment = await contentAttachmentRepository.getForItem(
      getDb(),
      institutionId,
      contentItemId,
    );
    if (!attachment || attachment.storageState !== "ready") {
      throw new ContentItemNotFoundError();
    }
    await assertStoredIntegrity(attachment);
    const result = await contentStorageAdapter.createSignedDownloadUrl(attachment.objectKey);
    return contentDownload(result, attachment);
  },
};
