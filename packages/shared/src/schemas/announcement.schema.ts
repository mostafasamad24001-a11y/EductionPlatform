import { z } from "zod";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export const announcementStatusSchema = z.enum(["draft", "published", "archived"]);
export type AnnouncementStatus = z.infer<typeof announcementStatusSchema>;
export const announcementVisibilitySchema = z.enum(["all", "students", "teachers", "parents"]);
export type AnnouncementVisibility = z.infer<typeof announcementVisibilitySchema>;

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

export const announcementIdParamsSchema = z.object({
  announcementId: uuid,
}).strict();

// ---------------------------------------------------------------------------
// Request schemas
// ---------------------------------------------------------------------------

export const createAnnouncementRequestSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(10000),
  visibility: announcementVisibilitySchema.optional(),
}).strict();

export const updateAnnouncementRequestSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  body: z.string().min(1).max(10000).optional(),
  visibility: announcementVisibilitySchema.optional(),
}).strict();

export const publishAnnouncementSchema = z.object({}).strict();

// ---------------------------------------------------------------------------
// Query schemas
// ---------------------------------------------------------------------------

export const listAnnouncementsQuerySchema = z.object({
  ...pagination,
}).strict();

// ---------------------------------------------------------------------------
// Response schemas
// ---------------------------------------------------------------------------

export const announcementSummarySchema = z.object({
  id: uuid,
  title: z.string().max(200),
  body: z.string().max(10000),
  status: announcementStatusSchema,
  visibility: announcementVisibilitySchema,
  pinned: z.boolean(),
  author: z.object({
    id: uuid,
    firstName: z.string().max(100),
    lastName: z.string().max(100),
  }).strict(),
  createdAt: instant,
  updatedAt: instant,
}).strict();

export const announcementDetailSchema = announcementSummarySchema.extend({
  publishedAt: instant.nullable(),
}).strict();

export const announcementListResponseSchema = z.object({
  items: z.array(announcementDetailSchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AnnouncementIdParams = z.infer<typeof announcementIdParamsSchema>;
export type CreateAnnouncementRequest = z.infer<typeof createAnnouncementRequestSchema>;
export type UpdateAnnouncementRequest = z.infer<typeof updateAnnouncementRequestSchema>;
export type PublishAnnouncement = z.infer<typeof publishAnnouncementSchema>;
export type ListAnnouncementsQuery = z.infer<typeof listAnnouncementsQuerySchema>;
export type AnnouncementSummary = z.infer<typeof announcementSummarySchema>;
export type AnnouncementDetail = z.infer<typeof announcementDetailSchema>;
export type AnnouncementListResponse = z.infer<typeof announcementListResponseSchema>;
