import { z } from "zod";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

export const notificationIdParamsSchema = z.object({
  notificationId: uuid,
}).strict();

// ---------------------------------------------------------------------------
// Query schemas
// ---------------------------------------------------------------------------

export const listNotificationsQuerySchema = z.object({
  ...pagination,
  unreadOnly: z.coerce.boolean().default(false),
}).strict();

// ---------------------------------------------------------------------------
// Response schemas
// ---------------------------------------------------------------------------

export const notificationListItemSchema = z.object({
  id: uuid,
  eventType: z.enum(["assignment_published", "assessment_published", "grade_released", "content_published"]),
  title: z.string().max(255),
  body: z.string().max(1000),
  targetPath: z.string().max(255),
  createdAt: instant,
  readAt: instant.nullable(),
}).strict();

export const notificationsListResponseSchema = z.object({
  notifications: z.array(notificationListItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

export const unreadCountResponseSchema = z.object({
  count: z.number().int().min(0),
}).strict();

export const markReadResponseSchema = z.object({
  readAt: instant,
}).strict();

export const markAllReadResponseSchema = z.object({
  updatedCount: z.number().int().min(0),
}).strict();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NotificationIdParams = z.infer<typeof notificationIdParamsSchema>;
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
export type NotificationListItem = z.infer<typeof notificationListItemSchema>;
export type NotificationsListResponse = z.infer<typeof notificationsListResponseSchema>;
export type UnreadCountResponse = z.infer<typeof unreadCountResponseSchema>;
export type MarkReadResponse = z.infer<typeof markReadResponseSchema>;
export type MarkAllReadResponse = z.infer<typeof markAllReadResponseSchema>;
