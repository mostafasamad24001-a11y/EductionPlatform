import { z } from "zod";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

const httpsUrl = z.string().max(2048).refine(
  (val) => /^https:\/\/.+/.test(val),
  { message: "URL must use HTTPS protocol" },
);

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

export const CONTENT_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

export const contentItemIdParamsSchema = z.object({
  contentItemId: uuid,
}).strict();

export const subjectOfferingIdParamsSchema = z.object({
  subjectOfferingId: uuid,
}).strict();

// ---------------------------------------------------------------------------
// Query schemas
// ---------------------------------------------------------------------------

export const listStudentOfferingsQuerySchema = z.object({
  ...pagination,
}).strict();

export const listManagementOfferingsQuerySchema = z.object({
  ...pagination,
}).strict();

export const listStudentContentQuerySchema = z.object({
  ...pagination,
  contentType: z.enum(["file", "url"]).optional(),
  q: z.string().trim().min(1).max(120).optional(),
}).strict();

export const listManagementContentQuerySchema = z.object({
  ...pagination,
  status: z.enum(["draft", "published", "archived"]).optional(),
}).strict();

// ---------------------------------------------------------------------------
// Request schemas
// ---------------------------------------------------------------------------

const fileContentSchema = z.object({
  subjectOfferingId: uuid,
  contentType: z.literal("file"),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  externalUrl: z.null().optional(),
});

const urlContentSchema = z.object({
  subjectOfferingId: uuid,
  contentType: z.literal("url"),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  externalUrl: httpsUrl,
});

export const createContentRequestSchema = z.discriminatedUnion("contentType", [
  fileContentSchema,
  urlContentSchema,
]);

export const patchContentRequestSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).nullable().optional(),
  externalUrl: httpsUrl.optional(),
}).strict();

export const createContentAttachmentReservationRequestSchema = z.object({
  originalFilename: z.string().trim().min(1).max(255),
  mimeType: z.enum([
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "image/png",
    "image/jpeg",
    "image/gif",
    "audio/mpeg",
    "audio/wav",
  ]),
  byteSize: z.number().int().min(1).max(CONTENT_ATTACHMENT_MAX_BYTES),
});

export const confirmContentAttachmentRequestSchema = z.object({}).strict();

// ---------------------------------------------------------------------------
// Response schemas
// ---------------------------------------------------------------------------

export const studentContentOfferingSummarySchema = z.object({
  subjectOfferingId: uuid,
  subjectName: z.string(),
  termName: z.string(),
  publishedCount: z.number().int().min(0),
}).strict();

export const managerContentOfferingSummarySchema = z.object({
  subjectOfferingId: uuid,
  subjectName: z.string(),
  termName: z.string(),
  totalCount: z.number().int(),
  draftCount: z.number().int(),
  publishedCount: z.number().int(),
  archivedCount: z.number().int(),
}).strict();

const contentAttachmentDetailSchema = z.object({
  id: uuid,
  originalFilename: z.string(),
  mimeType: z.string(),
  byteSize: z.number().int(),
  storageState: z.enum(["pending_upload", "ready", "cleanup_pending"]),
  uploadExpiresAt: instant,
}).strict();

export const managerContentItemSchema = z.object({
  id: uuid,
  subjectOfferingId: uuid,
  title: z.string(),
  description: z.string().nullable(),
  contentType: z.enum(["file", "url"]),
  externalUrl: z.string().nullable(),
  status: z.enum(["draft", "published", "archived"]),
  attachment: contentAttachmentDetailSchema.nullable(),
  createdAt: instant,
  updatedAt: instant,
}).strict();

export const studentContentItemSummarySchema = z.object({
  id: uuid,
  title: z.string(),
  description: z.string().nullable(),
  contentType: z.enum(["file", "url"]),
  externalUrl: z.string().nullable(),
  createdAt: instant,
}).strict();

export const studentContentItemDetailSchema = z.object({
  id: uuid,
  subjectOfferingId: uuid,
  title: z.string(),
  description: z.string().nullable(),
  contentType: z.enum(["file", "url"]),
  externalUrl: z.string().nullable(),
  status: z.literal("published"),
  createdAt: instant,
  updatedAt: instant,
}).strict();

export const managementContentItemSummarySchema = z.object({
  id: uuid,
  title: z.string(),
  description: z.string().nullable(),
  contentType: z.enum(["file", "url"]),
  status: z.enum(["draft", "published", "archived"]),
  createdAt: instant,
  updatedAt: instant,
}).strict();

export const contentAttachmentReservationResponseSchema = z.object({
  attachmentId: uuid,
  uploadUrl: z.string(),
  expiresAt: instant,
  requiredHeaders: z.record(z.string(), z.string()),
}).strict();

export const contentAttachmentConfirmResponseSchema = z.object({
  id: uuid,
  contentItemId: uuid,
  originalFilename: z.string(),
  mimeType: z.string(),
  byteSize: z.number().int(),
  storageState: z.literal("ready"),
  createdAt: instant,
}).strict();

export const contentDownloadResponseSchema = z.object({
  url: z.string(),
  expiresAt: instant,
  originalFilename: z.string(),
  mimeType: z.string(),
  byteSize: z.number().int().min(1),
}).strict();

// ---------------------------------------------------------------------------
// Paginated response schemas
// ---------------------------------------------------------------------------

export const studentOfferingsResponseSchema = z.object({
  offerings: z.array(studentContentOfferingSummarySchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

export const managementOfferingsResponseSchema = z.object({
  offerings: z.array(managerContentOfferingSummarySchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

export const studentContentListResponseSchema = z.object({
  items: z.array(studentContentItemSummarySchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

export const managementContentListResponseSchema = z.object({
  items: z.array(managementContentItemSummarySchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

// ---------------------------------------------------------------------------
// Allowed MIME types (for bucket setup / validation)
// ---------------------------------------------------------------------------

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
  "image/gif",
  "audio/mpeg",
  "audio/wav",
] as const;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ContentStatus = "draft" | "published" | "archived";
export type ContentItemIdParams = z.infer<typeof contentItemIdParamsSchema>;
export type SubjectOfferingIdParams = z.infer<typeof subjectOfferingIdParamsSchema>;
export type ListStudentOfferingsQuery = z.infer<typeof listStudentOfferingsQuerySchema>;
export type ListManagementOfferingsQuery = z.infer<typeof listManagementOfferingsQuerySchema>;
export type ListStudentContentQuery = z.infer<typeof listStudentContentQuerySchema>;
export type ListManagementContentQuery = z.infer<typeof listManagementContentQuerySchema>;
export type CreateContentRequest = z.infer<typeof createContentRequestSchema>;
export type PatchContentRequest = z.infer<typeof patchContentRequestSchema>;
export type CreateContentAttachmentReservationRequest = z.infer<typeof createContentAttachmentReservationRequestSchema>;
export type ConfirmContentAttachmentRequest = z.infer<typeof confirmContentAttachmentRequestSchema>;
export type StudentContentOfferingSummary = z.infer<typeof studentContentOfferingSummarySchema>;
export type ManagerContentOfferingSummary = z.infer<typeof managerContentOfferingSummarySchema>;
export type ManagerContentItem = z.infer<typeof managerContentItemSchema>;
export type StudentContentItemSummary = z.infer<typeof studentContentItemSummarySchema>;
export type StudentContentItemDetail = z.infer<typeof studentContentItemDetailSchema>;
export type ManagementContentItemSummary = z.infer<typeof managementContentItemSummarySchema>;
export type ContentAttachmentReservationResponse = z.infer<typeof contentAttachmentReservationResponseSchema>;
export type ContentAttachmentConfirmResponse = z.infer<typeof contentAttachmentConfirmResponseSchema>;
export type ContentDownloadResponse = z.infer<typeof contentDownloadResponseSchema>;
export type StudentOfferingsResponse = z.infer<typeof studentOfferingsResponseSchema>;
export type ManagementOfferingsResponse = z.infer<typeof managementOfferingsResponseSchema>;
export type StudentContentListResponse = z.infer<typeof studentContentListResponseSchema>;
export type ManagementContentListResponse = z.infer<typeof managementContentListResponseSchema>;
