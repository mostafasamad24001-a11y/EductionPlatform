import { z } from "zod";

const optionalCode = z
  .string()
  .trim()
  .max(50)
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

export const sessionTypeStatusSchema = z.enum(["active", "archived"]);

export const sessionTypeSummarySchema = z.object({
  id: z.string().guid(),
  name: z.string(),
  code: z.string().nullable(),
  status: sessionTypeStatusSchema,
});

export const sessionTypeResponseSchema = sessionTypeSummarySchema.extend({
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const sessionTypeIdParamsSchema = z.object({ id: z.string().guid() }).strict();

export const listSessionTypesQuerySchema = z.object({
  q: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  status: sessionTypeStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

export const sessionTypeListResponseSchema = z.object({
  sessionTypes: z.array(sessionTypeResponseSchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
});

export const createSessionTypeRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: optionalCode,
}).strict();

export const updateSessionTypeRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: optionalCode,
  status: sessionTypeStatusSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one field must be provided",
});

export type SessionTypeStatus = z.infer<typeof sessionTypeStatusSchema>;
export type SessionTypeSummary = z.infer<typeof sessionTypeSummarySchema>;
export type SessionTypeResponse = z.infer<typeof sessionTypeResponseSchema>;
export type ListSessionTypesQuery = z.infer<typeof listSessionTypesQuerySchema>;
export type CreateSessionTypeRequest = z.infer<typeof createSessionTypeRequestSchema>;
export type UpdateSessionTypeRequest = z.infer<typeof updateSessionTypeRequestSchema>;
