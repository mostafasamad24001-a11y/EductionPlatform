import { z } from "zod";

/**
 * Support Requests V2 — shared schemas (Phase 8, Prompt 7).
 *
 * Layer separation (absolute rule): a Support Case is durable domain state; a
 * Notification only reports a case event; Audit only records privileged
 * mutations. Nothing in this file defines delivery or audit behavior.
 *
 * Server-authority rule: every server-owned field (requester, tenant, status,
 * case number, timestamps, message visibility, author) is ABSENT from the
 * request schemas below. The requester reply schema deliberately has no
 * `visibility` knob - the internal-note path is a separate staff-only route.
 */

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

// ---------------------------------------------------------------------------
// Domain enums
// ---------------------------------------------------------------------------

export const supportCaseStatusSchema = z.enum([
  "open",
  "in_progress",
  "resolved",
  "closed",
]);
export type SupportCaseStatus = z.infer<typeof supportCaseStatusSchema>;

export const supportCaseStatusActionSchema = z.enum([
  "start",
  "resolve",
  "close",
  "reopen",
]);
export type SupportCaseStatusAction = z.infer<typeof supportCaseStatusActionSchema>;

/**
 * Queue sort allowlist (Prompt 8). The repository maps these to typed columns
 * via a fixed record — never string interpolation — so a sort key can never be
 * injected into SQL.
 */
export const supportCaseSortBySchema = z.enum(["lastActivity", "createdAt"]);
export type SupportCaseSortBy = z.infer<typeof supportCaseSortBySchema>;

export const supportCaseSortOrderSchema = z.enum(["asc", "desc"]);
export type SupportCaseSortOrder = z.infer<typeof supportCaseSortOrderSchema>;

/** Server-owned message visibility. Never accepted from a client body. */
export const supportMessageVisibilitySchema = z.enum(["public", "internal"]);
export type SupportMessageVisibility = z.infer<typeof supportMessageVisibilitySchema>;

// ---------------------------------------------------------------------------
// Attachment policy (engineering decisions - Phase-5 storage reuse)
// ---------------------------------------------------------------------------

/**
 * Content-type allowlist mirrors the Phase-5 `assignment-attachment` policy;
 * support inherits the generalized private-storage policy verbatim.
 */
export const SUPPORT_ATTACHMENT_CONTENT_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "text/plain",
] as const;

export const supportAttachmentContentTypeSchema = z.enum(
  SUPPORT_ATTACHMENT_CONTENT_TYPES,
);

/** Per-file byte cap (engineering decision, enforced server-side). */
export const SUPPORT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024; // 5 MiB

/** Per-message attachment count cap (engineering decision). */
export const SUPPORT_ATTACHMENT_MAX_COUNT = 5;

export const supportOriginalFilenameSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\x20-\x7E]+$/, "Filename must contain printable characters only");

// ---------------------------------------------------------------------------
// Text bounds
// ---------------------------------------------------------------------------

export const supportSubjectSchema = z
  .string()
  .trim()
  .min(1, "Subject is required")
  .max(200, "Subject is too long");

export const supportMessageBodySchema = z
  .string()
  .trim()
  .min(1, "Message is required")
  .max(5000, "Message is too long");

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

export const supportCaseIdParamsSchema = z.object({
  caseId: uuid,
}).strict();

export const supportCaseMessageParamsSchema = z.object({
  caseId: uuid,
  messageId: uuid,
}).strict();

export const supportCaseMessageAttachmentParamsSchema = z.object({
  caseId: uuid,
  messageId: uuid,
  attachmentId: uuid,
}).strict();

// ---------------------------------------------------------------------------
// Attachment reference (finalize-time confirm; branding-logo precedent)
// ---------------------------------------------------------------------------

export const supportAttachmentRefSchema = z
  .object({
    /** Server-issued object key from a reservation. Re-validated server-side. */
    objectKey: z.string().min(1).max(500),
    originalFilename: supportOriginalFilenameSchema,
    contentType: supportAttachmentContentTypeSchema,
  })
  .strict();

export const supportAttachmentReservationRequestSchema = z
  .object({
    originalFilename: supportOriginalFilenameSchema,
    contentType: supportAttachmentContentTypeSchema,
    byteSize: z
      .number({ error: "byteSize is required" })
      .int()
      .min(1, "Attachment must not be empty")
      .max(
        SUPPORT_ATTACHMENT_MAX_BYTES,
        `Attachment exceeds the ${SUPPORT_ATTACHMENT_MAX_BYTES} byte limit`,
      ),
  })
  .strict();

export const supportAttachmentReservationResponseSchema = z
  .object({
    objectKey: z.string().min(1),
    uploadUrl: z.string().min(1),
    uploadExpiresAt: instant,
    requiredHeaders: z.record(z.string(), z.string()),
  })
  .strict();

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export const createSupportCaseRequestSchema = z
  .object({
    subject: supportSubjectSchema,
    message: supportMessageBodySchema,
    attachmentRefs: z.array(supportAttachmentRefSchema).max(SUPPORT_ATTACHMENT_MAX_COUNT).optional(),
  })
  .strict();

export const addSupportReplyRequestSchema = z
  .object({
    message: supportMessageBodySchema,
    attachmentRefs: z.array(supportAttachmentRefSchema).max(SUPPORT_ATTACHMENT_MAX_COUNT).optional(),
  })
  .strict();

export const addSupportInternalNoteRequestSchema = z
  .object({
    note: supportMessageBodySchema,
    attachmentRefs: z.array(supportAttachmentRefSchema).max(SUPPORT_ATTACHMENT_MAX_COUNT).optional(),
  })
  .strict();

export const supportStatusActionRequestSchema = z
  .object({
    action: supportCaseStatusActionSchema,
    expectedVersion: z.number().int().min(1),
  })
  .strict();

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const listOwnSupportCasesQuerySchema = z
  .object({
    ...pagination,
    status: supportCaseStatusSchema.optional(),
  })
  .strict();

/** Bounded, escaped subject substring term (server parameterizes it). */
export const supportSubjectSearchTermSchema = z
  .string()
  .trim()
  .min(1)
  .max(100);

/** Normalized case-number lookup term (exact match after normalization). */
export const supportCaseNumberSearchTermSchema = z
  .string()
  .trim()
  .min(1)
  .max(20);

/** A bounded instant used for created/activity date-range filters. */
export const supportQueueDateFilterSchema = z.coerce.date();

export const listSupportCasesQuerySchema = z
  .object({
    ...pagination,
    status: supportCaseStatusSchema.optional(),
    /** Subject substring search (authorized, tenant-scoped, escaped). */
    q: supportSubjectSearchTermSchema.optional(),
    /** Exact case-number lookup (normalized; anti-enumeration empty result). */
    caseNumber: supportCaseNumberSearchTermSchema.optional(),
    createdFrom: supportQueueDateFilterSchema.optional(),
    createdTo: supportQueueDateFilterSchema.optional(),
    activityFrom: supportQueueDateFilterSchema.optional(),
    activityTo: supportQueueDateFilterSchema.optional(),
    sortBy: supportCaseSortBySchema.default("lastActivity"),
    sortOrder: supportCaseSortOrderSchema.default("desc"),
  })
  .strict();

export const listSupportMessagesQuerySchema = z
  .object({
    ...pagination,
  })
  .strict();

export const listSupportTimelineQuerySchema = z
  .object({
    ...pagination,
  })
  .strict();

// ---------------------------------------------------------------------------
// Response DTOs - queue counts (server-computed; same auth as queue)
// ---------------------------------------------------------------------------

export const supportQueueCountsSchema = z
  .object({
    open: z.number().int().min(0),
    in_progress: z.number().int().min(0),
    resolved: z.number().int().min(0),
    closed: z.number().int().min(0),
    total: z.number().int().min(0),
  })
  .strict();

// ---------------------------------------------------------------------------
// Response DTOs - requester projection (internal notes NEVER present)
// ---------------------------------------------------------------------------

export const supportAttachmentSummarySchema = z
  .object({
    id: uuid,
    originalFilename: z.string().max(255),
    contentType: z.string().max(100),
    byteSize: z.number().int().min(0),
    createdAt: instant,
  })
  .strict();

export const supportAttachmentAccessResponseSchema = supportAttachmentSummarySchema
  .extend({
    /** Short-lived, ephemeral signed read capability. Never persisted. */
    url: z.string().min(1),
    expiresAt: instant,
  })
  .strict();

export const supportMessageAuthorSchema = z
  .object({
    membershipId: uuid,
    displayName: z.string().max(200),
    kind: z.enum(["requester", "support"]),
  })
  .strict();

export const supportMessageSchema = z
  .object({
    id: uuid,
    author: supportMessageAuthorSchema,
    body: z.string().max(5000),
    createdAt: instant,
    attachments: z.array(supportAttachmentSummarySchema),
  })
  .strict();

export const supportStatusHistoryEntrySchema = z
  .object({
    id: uuid,
    fromStatus: supportCaseStatusSchema.nullable(),
    toStatus: supportCaseStatusSchema,
    actor: supportMessageAuthorSchema,
    occurredAt: instant,
  })
  .strict();

export const supportCaseSummarySchema = z
  .object({
    id: uuid,
    caseNumber: z.string().regex(/^SC-\d{6,}$/),
    subject: z.string().max(200),
    status: supportCaseStatusSchema,
    version: z.number().int().min(1),
    createdAt: instant,
    lastActivityAt: instant,
  })
  .strict();

export const supportCaseDetailSchema = supportCaseSummarySchema.extend({
  resolvedAt: instant.nullable(),
  closedAt: instant.nullable(),
  messages: z.array(supportMessageSchema),
  statusHistory: z.array(supportStatusHistoryEntrySchema),
}).strict();

export const supportCaseListResponseSchema = z
  .object({
    items: z.array(supportCaseSummarySchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export const supportMessageListResponseSchema = z
  .object({
    items: z.array(supportMessageSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Response DTOs - staff projection (adds requester context + internal notes)
// ---------------------------------------------------------------------------

export const supportRequesterContextSchema = z
  .object({
    membershipId: uuid,
    displayName: z.string().max(200),
  })
  .strict();

export const staffSupportMessageSchema = supportMessageSchema.extend({
  visibility: supportMessageVisibilitySchema,
}).strict();

export const staffSupportCaseSummarySchema = supportCaseSummarySchema.extend({
  requester: supportRequesterContextSchema,
  lastActivityAt: instant,
}).strict();

export const staffSupportCaseDetailSchema = staffSupportCaseSummarySchema.extend({
  resolvedAt: instant.nullable(),
  closedAt: instant.nullable(),
  messages: z.array(staffSupportMessageSchema),
  statusHistory: z.array(supportStatusHistoryEntrySchema),
}).strict();

export const staffSupportCaseListResponseSchema = z
  .object({
    items: z.array(staffSupportCaseSummarySchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Response DTOs - case activity timeline (derived read model, not Audit)
// ---------------------------------------------------------------------------

const timelineActorSchema = z
  .object({
    membershipId: uuid,
    displayName: z.string().max(200),
    kind: z.enum(["requester", "support"]),
  })
  .strict();

export const supportCaseCreatedTimelineEventSchema = z
  .object({
    id: uuid,
    type: z.literal("case_created"),
    occurredAt: instant,
    actor: timelineActorSchema,
  })
  .strict();

export const supportMessageTimelineEventSchema = z
  .object({
    id: uuid,
    type: z.literal("message"),
    occurredAt: instant,
    actor: timelineActorSchema,
    body: z.string().max(5000),
    attachments: z.array(supportAttachmentSummarySchema),
  })
  .strict();

export const supportInternalNoteTimelineEventSchema = z
  .object({
    id: uuid,
    type: z.literal("internal_note"),
    occurredAt: instant,
    actor: timelineActorSchema,
    body: z.string().max(5000),
    attachments: z.array(supportAttachmentSummarySchema),
  })
  .strict();

export const supportStatusChangedTimelineEventSchema = z
  .object({
    id: uuid,
    type: z.literal("status_changed"),
    occurredAt: instant,
    actor: timelineActorSchema,
    fromStatus: supportCaseStatusSchema.nullable(),
    toStatus: supportCaseStatusSchema,
  })
  .strict();

/** Staff timeline: case_created + message + internal_note + status_changed. */
export const staffSupportTimelineEventSchema = z.discriminatedUnion("type", [
  supportCaseCreatedTimelineEventSchema,
  supportMessageTimelineEventSchema,
  supportInternalNoteTimelineEventSchema,
  supportStatusChangedTimelineEventSchema,
]);

/** Requester timeline: internal_note is structurally absent (no leak). */
export const requesterSupportTimelineEventSchema = z.discriminatedUnion("type", [
  supportCaseCreatedTimelineEventSchema,
  supportMessageTimelineEventSchema,
  supportStatusChangedTimelineEventSchema,
]);

export const staffSupportTimelineListResponseSchema = z
  .object({
    items: z.array(staffSupportTimelineEventSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export const requesterSupportTimelineListResponseSchema = z
  .object({
    items: z.array(requesterSupportTimelineEventSchema),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SupportCaseIdParams = z.infer<typeof supportCaseIdParamsSchema>;
export type SupportCaseMessageParams = z.infer<typeof supportCaseMessageParamsSchema>;
export type SupportCaseMessageAttachmentParams = z.infer<typeof supportCaseMessageAttachmentParamsSchema>;
export type SupportAttachmentRef = z.infer<typeof supportAttachmentRefSchema>;
export type SupportAttachmentReservationRequest = z.infer<typeof supportAttachmentReservationRequestSchema>;
export type SupportAttachmentReservationResponse = z.infer<typeof supportAttachmentReservationResponseSchema>;
export type SupportAttachmentAccessResponse = z.infer<typeof supportAttachmentAccessResponseSchema>;
export type CreateSupportCaseRequest = z.infer<typeof createSupportCaseRequestSchema>;
export type AddSupportReplyRequest = z.infer<typeof addSupportReplyRequestSchema>;
export type AddSupportInternalNoteRequest = z.infer<typeof addSupportInternalNoteRequestSchema>;
export type SupportStatusActionRequest = z.infer<typeof supportStatusActionRequestSchema>;
export type ListOwnSupportCasesQuery = z.infer<typeof listOwnSupportCasesQuerySchema>;
export type ListSupportCasesQuery = z.infer<typeof listSupportCasesQuerySchema>;
export type ListSupportMessagesQuery = z.infer<typeof listSupportMessagesQuerySchema>;
export type SupportAttachmentSummary = z.infer<typeof supportAttachmentSummarySchema>;
export type SupportMessageAuthor = z.infer<typeof supportMessageAuthorSchema>;
export type SupportMessage = z.infer<typeof supportMessageSchema>;
export type StaffSupportMessage = z.infer<typeof staffSupportMessageSchema>;
export type SupportStatusHistoryEntry = z.infer<typeof supportStatusHistoryEntrySchema>;
export type SupportCaseSummary = z.infer<typeof supportCaseSummarySchema>;
export type SupportCaseDetail = z.infer<typeof supportCaseDetailSchema>;
export type StaffSupportCaseSummary = z.infer<typeof staffSupportCaseSummarySchema>;
export type StaffSupportCaseDetail = z.infer<typeof staffSupportCaseDetailSchema>;
export type SupportCaseListResponse = z.infer<typeof supportCaseListResponseSchema>;
export type StaffSupportCaseListResponse = z.infer<typeof staffSupportCaseListResponseSchema>;
export type SupportMessageListResponse = z.infer<typeof supportMessageListResponseSchema>;
export type ListSupportTimelineQuery = z.infer<typeof listSupportTimelineQuerySchema>;
export type SupportQueueCounts = z.infer<typeof supportQueueCountsSchema>;
export type SupportTimelineActor = z.infer<typeof timelineActorSchema>;
export type SupportCaseCreatedTimelineEvent = z.infer<typeof supportCaseCreatedTimelineEventSchema>;
export type SupportMessageTimelineEvent = z.infer<typeof supportMessageTimelineEventSchema>;
export type SupportInternalNoteTimelineEvent = z.infer<typeof supportInternalNoteTimelineEventSchema>;
export type SupportStatusChangedTimelineEvent = z.infer<typeof supportStatusChangedTimelineEventSchema>;
export type StaffSupportTimelineEvent = z.infer<typeof staffSupportTimelineEventSchema>;
export type RequesterSupportTimelineEvent = z.infer<typeof requesterSupportTimelineEventSchema>;
export type StaffSupportTimelineListResponse = z.infer<typeof staffSupportTimelineListResponseSchema>;
export type RequesterSupportTimelineListResponse = z.infer<typeof requesterSupportTimelineListResponseSchema>;
