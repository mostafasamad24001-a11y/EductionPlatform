import type {
  ManagerContentItem,
  ManagementContentItemSummary,
  StudentContentItemSummary,
  StudentContentItemDetail,
  ContentAttachmentReservationResponse,
  ContentAttachmentConfirmResponse,
  ContentDownloadResponse,
  StudentContentOfferingSummary,
  ManagerContentOfferingSummary,
} from "@education-template/shared";
import type { ContentItemContext, ContentItemRow } from "./content.repository.js";
import type { AttachmentContext, AttachmentRow } from "./content-attachment.repository.js";

/** Union type accepting both legacy (string) and provider (Date) expiresAt. */
type ExpiresAt = string | Date;

interface LegacySignedUploadResult {
  uploadUrl: string;
  expiresAt: ExpiresAt;
  requiredHeaders: Record<string, string>;
}

interface LegacySignedDownloadResult {
  url: string;
  expiresAt: ExpiresAt;
}

interface AttachmentLike {
  id: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  storageState: "pending_upload" | "ready" | "cleanup_pending";
  uploadExpiresAt: Date | null;
  createdAt: Date;
}

function iso(date: Date | null | undefined): string | null {
  if (!date) return null;
  return date instanceof Date ? date.toISOString() : new Date(date).toISOString();
}

export function managerContentItem(
  item: ContentItemContext,
  attachment: AttachmentContext | null,
): ManagerContentItem {
  return {
    id: item.contentItemId,
    subjectOfferingId: item.subjectOfferingId,
    title: item.title,
    description: item.description,
    contentType: item.contentType,
    externalUrl: item.externalUrl,
    status: item.status,
    attachment: attachment
      ? {
          id: attachment.attachmentId,
          originalFilename: attachment.originalFilename,
          mimeType: attachment.mimeType,
          byteSize: attachment.byteSize,
          storageState: attachment.storageState,
          uploadExpiresAt: iso(attachment.uploadExpiresAt)!,
        }
      : null,
    createdAt: iso(item.createdAt)!,
    updatedAt: iso(item.updatedAt)!,
  };
}

export function managerContentItemFromRows(
  itemRow: ContentItemRow,
  attachmentRow: AttachmentLike | null,
): ManagerContentItem {
  return {
    id: itemRow.id,
    subjectOfferingId: itemRow.subjectOfferingId,
    title: itemRow.title,
    description: itemRow.description,
    contentType: itemRow.contentType,
    externalUrl: itemRow.externalUrl,
    status: itemRow.status,
    attachment: attachmentRow
      ? {
          id: attachmentRow.id,
          originalFilename: attachmentRow.originalFilename,
          mimeType: attachmentRow.mimeType,
          byteSize: attachmentRow.byteSize,
          storageState: attachmentRow.storageState,
          uploadExpiresAt: iso(attachmentRow.uploadExpiresAt)!,
        }
      : null,
    createdAt: iso(itemRow.createdAt)!,
    updatedAt: iso(itemRow.updatedAt)!,
  };
}

export function managementContentItemSummary(row: ContentItemRow): ManagementContentItemSummary {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    contentType: row.contentType,
    status: row.status,
    createdAt: iso(row.createdAt)!,
    updatedAt: iso(row.updatedAt)!,
  };
}

export function studentContentItemSummary(row: ContentItemRow): StudentContentItemSummary {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    contentType: row.contentType,
    externalUrl: row.externalUrl,
    createdAt: iso(row.createdAt)!,
  };
}

export function studentContentItemDetail(row: ContentItemRow): StudentContentItemDetail {
  return {
    id: row.id,
    subjectOfferingId: row.subjectOfferingId,
    title: row.title,
    description: row.description,
    contentType: row.contentType,
    externalUrl: row.externalUrl,
    status: "published",
    createdAt: iso(row.createdAt)!,
    updatedAt: iso(row.updatedAt)!,
  };
}

interface LegacySignedUploadResult {
  uploadUrl: string;
  expiresAt: ExpiresAt;
  requiredHeaders: Record<string, string>;
}

interface LegacySignedDownloadResult {
  url: string;
  expiresAt: ExpiresAt;
}

export function contentAttachmentReservation(
  attachmentId: string,
  result: LegacySignedUploadResult,
): ContentAttachmentReservationResponse {
  return {
    attachmentId,
    uploadUrl: result.uploadUrl,
    expiresAt: typeof result.expiresAt === "string" ? result.expiresAt : result.expiresAt.toISOString(),
    requiredHeaders: result.requiredHeaders,
  };
}

export function contentAttachmentConfirm(attachment: AttachmentRow): ContentAttachmentConfirmResponse {
  return {
    id: attachment.id,
    contentItemId: attachment.contentItemId,
    originalFilename: attachment.originalFilename,
    mimeType: attachment.mimeType,
    byteSize: attachment.byteSize,
    storageState: "ready",
    createdAt: iso(attachment.createdAt)!,
  };
}

export function contentDownload(
  result: LegacySignedDownloadResult,
  attachment: Pick<AttachmentContext, "originalFilename" | "mimeType" | "byteSize">,
): ContentDownloadResponse {
  return {
    url: result.url,
    expiresAt: typeof result.expiresAt === "string" ? result.expiresAt : result.expiresAt.toISOString(),
    originalFilename: attachment.originalFilename,
    mimeType: attachment.mimeType,
    byteSize: attachment.byteSize,
  };
}

export function studentContentOfferingSummary(row: {
  subjectOfferingId: string;
  subjectName: string;
  termName: string;
  publishedCount: number;
}): StudentContentOfferingSummary {
  return {
    subjectOfferingId: row.subjectOfferingId,
    subjectName: row.subjectName,
    termName: row.termName,
    publishedCount: row.publishedCount,
  };
}

export function managerContentOfferingSummary(row: {
  subjectOfferingId: string;
  subjectName: string;
  termName: string;
  totalCount: number;
  draftCount: number;
  publishedCount: number;
  archivedCount: number;
}): ManagerContentOfferingSummary {
  return {
    subjectOfferingId: row.subjectOfferingId,
    subjectName: row.subjectName,
    termName: row.termName,
    totalCount: row.totalCount,
    draftCount: row.draftCount,
    publishedCount: row.publishedCount,
    archivedCount: row.archivedCount,
  };
}
